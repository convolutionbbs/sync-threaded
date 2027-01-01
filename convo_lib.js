// Conversations — threading + text helpers. No console use here, so jsexec tests can load it headless.
// Synchronet JS (SpiderMonkey 1.8.5): ES5 only — var, no arrow functions, no String.repeat.
"use strict";
require("sbbsdefs.js", "MSG_DELETE");

var CONVO_SUBJ_DAYS = 120;   // subject-only matching: parent thread must have a post within this many days
var CONVO_PREFIX = 20;       // QWK cuts subjects to 25 chars; subjects this long also match on their first 20

function convoRepeat(ch, n) { var s = ""; while (n-- > 0) s += ch; return s; }

function convoNetworked(code) {
	return !!(msg_area.sub[code].settings & (SUB_QNET | SUB_PNET | SUB_FIDO | SUB_INET));
}

// Saves a post the way bbs.post_msg does: the caller's name for this area, reply links, signature, post count.
// parent = the full header of the post being replied to, or null. Synchronet's network export works from the saved post.
function convoSavePost(code, to, subject, body, parent) {
	var sub = msg_area.sub[code], mb = new MsgBase(code);
	if (!mb.open()) return false;
	var hdr = { to: to, from: (sub.settings & SUB_NAME) ? user.name : user.alias, from_ext: String(user.number), subject: subject,
		columns: 80, editor: "Convolution" };
	var toUser = system.matchuser(to);
	if (toUser) hdr.to_ext = String(toUser);
	convoLinkReply(hdr, parent);
	var ok = convoSave(mb, hdr, convoSigned(body));
	mb.close();
	if (ok) user.posted_message();
	return ok;
}

// Saves a letter to someone on this board. parent = the full header of the letter being replied to, or null.
function convoSaveMail(number, subject, body, parent) {
	var mb = new MsgBase("mail");
	if (!mb.open()) return false;
	var hdr = { to: new User(number).alias, to_ext: String(number), from: user.alias, from_ext: String(user.number), subject: subject,
		columns: 80, editor: "Convolution" };
	convoLinkReply(hdr, parent);
	var ok = convoSave(mb, hdr, convoSigned(body));
	if (ok && parent) {
		var old = mb.get_msg_header(false, parent.number, false);
		if (old) {
			old.attr |= MSG_REPLIED;
			mb.put_msg_header(old);
		}
	}
	mb.close();
	if (ok) user.sent_email(1, number == 1);
	return ok;
}

function convoLinkReply(hdr, parent) {
	if (!parent) return;
	hdr.thread_back = parent.number;
	hdr.thread_id = parent.thread_id || parent.number;
	if (parent.id) hdr.reply_id = parent.id;
	if (parent.ftn_msgid) hdr.ftn_reply = parent.ftn_msgid;
}

function convoSigned(body) {
	var sig = new File(system.data_dir + "user/" + format("%04d", user.number) + ".sig");
	if (sig.open("r")) {
		body += "\r\n\r\n" + sig.read();
		sig.close();
	}
	return body;
}

function convoSave(mb, hdr, body) {
	return typeof client == "undefined" ? mb.save_msg(hdr, body) : mb.save_msg(hdr, client, body);
}

// "Re: Re^2: AW: Topic" -> "topic"
function convoNormSubj(s) {
	return String(s || "").replace(/^\s*(((re|aw|sv)(\^\d+)?|fwd?)\s*:\s*)+/i, "").replace(/\s+/g, " ").toLowerCase().trim();
}
function convoIsReply(s) { return /^\s*(re|aw|sv)(\^\d+)?\s*:/i.test(String(s || "")); }

var CONVO_MAX_POSTS = 5000;  // newest posts loaded per area unless modopts.ini says otherwise (5,000 take 0.5-1 s, a 30,000-post area 3-4 s in full)

// When a post counts as "active": written date, unless that's in the future or far after it arrived
// (broken clocks: some posts claim 2033/2037) - then the arrival date.
function convoTime(h) {
	var w = h.when_written_time, r = h.when_imported_time || w;
	return (w > r + 2 * 86400) ? r : w;
}

// Newest readable headers of a sub, oldest first. Returns null if the base can't be opened.
function convoLoadHeaders(code, max) {
	var mb = new MsgBase(code);
	if (!mb.open()) return null;
	var list = [], total = mb.total_msgs, first = Math.max(0, total - (max || CONVO_MAX_POSTS));
	for (var i = first; i < total; i++) {
		var h = mb.get_msg_header(true, i, false);
		if (!h || (h.attr & MSG_DELETE)) continue;
		if ((h.attr & MSG_MODERATED) && !(h.attr & MSG_VALIDATED)) continue;
		if (h.type == MSG_TYPE_BALLOT || h.type == MSG_TYPE_POLL_CLOSURE) continue;  // votes aren't posts
		h.t = convoTime(h);
		list.push(h);
	}
	mb.close();
	list.sort(function (a, b) { return a.number - b.number; });
	return list;
}

// Group headers into threads, in two passes.
// 1) Real reply links, whatever the dates (other systems' clocks disagree, so a reply can be dated before its
//    parent): parent = thread_back, else thread_id, if that post is loaded. Link loops are cut.
// 2) The posts left with no parent are taken in date order (QWK backlogs arrive out of number order) and may join
//    a conversation by subject. A post without "Re:" joins only if it's addressed to someone who posted in a
//    same-subject conversation (ILink replies often drop "Re:"); a "Re:" post joins the same-subject conversation
//    closest to it in time. At the end, a conversation that starts with a "Re:" post (its clock put it before the
//    post it answers) merges into the nearest same-subject conversation that starts with an original post.
//    It hangs under the latest post by the person it's addressed to, else under the conversation's first post.
// Returns threads sorted by newest activity first. Each thread: {root, posts[], last, newCount, info}.
// scanPtr: posts with number > scanPtr count as new (0 = nothing counted as new).
function convoBuildThreads(hdrs, scanPtr) {
	var byNum = {}, par = {}, how = {}, i, n;
	scanPtr = scanPtr || 0;
	for (i = 0; i < hdrs.length; i++) byNum[hdrs[i].number] = hdrs[i];
	for (i = 0; i < hdrs.length; i++) {
		var h = hdrs[i]; n = h.number; par[n] = 0; how[n] = "";
		if (h.thread_back && h.thread_back != n && byNum[h.thread_back]) { par[n] = h.thread_back; how[n] = "link"; }
		else if (h.thread_id && h.thread_id != n && byNum[h.thread_id]) { par[n] = h.thread_id; how[n] = "id"; }
	}
	for (i = 0; i < hdrs.length; i++) {          // cut loops: a post whose ancestors lead back to itself
		n = hdrs[i].number;
		for (var x = par[n], steps = 0; x && steps <= hdrs.length; x = par[x], steps++)
			if (x == n) { par[n] = 0; how[n] = ""; break; }
	}
	function rootOf(m) { while (par[m]) m = par[m]; return m; }
	var members = {}, roots = [];
	for (i = 0; i < hdrs.length; i++) {
		var r = rootOf(hdrs[i].number);
		if (!members[r]) { members[r] = []; roots.push(byNum[r]); }
		members[r].push(hdrs[i]);
	}
	roots.sort(function (a, b) { return a.t - b.t || a.number - b.number; });
	// Conversations by subject key, and by poster: without the second, an area where a robot posts thousands of
	// files under one subject compares every post with every other (12 s for 5,000 posts).
	// The prefixes keep a subject or name like "constructor" from hitting a built-in property.
	var bySubj = {}, byPoster = {}, groups = [], WIN = CONVO_SUBJ_DAYS * 86400;
	function keysOf(subj) {
		var k = convoNormSubj(subj);
		return k.length >= CONVO_PREFIX ? ["=" + k, "^" + k.substr(0, CONVO_PREFIX)] : ["=" + k];
	}
	function nameOf(s) { return "@" + String(s || "").toLowerCase(); }
	// g.who: each poster's latest post in the conversation. g.keys: its subject keys, with its place in each list.
	function notePosters(g, mem) {
		for (var j = 0; j < mem.length; j++) {
			var w = nameOf(mem[j].from);
			if (!g.who[w]) (byPoster[w] || (byPoster[w] = [])).push(g);
			if (!g.who[w] || mem[j].t >= g.who[w].t) g.who[w] = mem[j];
		}
	}
	function noteKeys(g, mem) {
		for (var j = 0; j < mem.length; j++) {
			var ks = keysOf(mem[j].subject);
			for (var q = 0; q < ks.length; q++) {
				if (g.keys[ks[q]] !== undefined) continue;
				var l = bySubj[ks[q]] || (bySubj[ks[q]] = []);
				g.keys[ks[q]] = l.length;
				l.push(g);
			}
		}
	}
	// Conversations with this subject key that the poster wrote in, in the order of the subject's list.
	function withPoster(key, w) {
		var l = bySubj[key] || [], m = byPoster[w] || [];
		if (l.length <= m.length) return l.filter(function (g) { return g.who[w]; });
		return m.filter(function (g) { return g.keys[key] !== undefined; }).sort(function (a, b) { return a.keys[key] - b.keys[key]; });
	}
	function gap(g, t) { return t < g.firstT ? g.firstT - t : (t > g.lastT ? t - g.lastT : 0); }
	function place(rt) {
		var mem = members[rt.number], firstT = rt.t, lastT = rt.t, j, q;
		for (j = 0; j < mem.length; j++) { if (mem[j].t > lastT) lastT = mem[j].t; if (mem[j].t < firstT) firstT = mem[j].t; }
		var to = nameOf(rt.to), isRe = convoIsReply(rt.subject), best = null, byTo = null;
		var ks = keysOf(rt.subject), cands = [];
		// without "Re:" only a conversation the addressee posted in counts
		for (q = 0; q < ks.length; q++) cands = cands.concat(isRe ? bySubj[ks[q]] || [] : withPoster(ks[q], to));
		for (q = 0; q < cands.length; q++) {
			var g = cands[q];
			if (gap(g, rt.t) >= WIN) continue;
			var who = g.who[to] || null;
			// prefer a conversation where the addressee posted, then the one closest in time
			if (!best || (who && !byTo) || (!!who == !!byTo && gap(g, rt.t) < gap(best, rt.t))) { best = g; byTo = who; }
		}
		if (best) {
			par[rt.number] = (byTo || best.root).number; how[rt.number] = "subject";
			best.posts = best.posts.concat(mem);
			if (lastT > best.lastT) best.lastT = lastT;
			if (firstT < best.firstT) best.firstT = firstT;
			notePosters(best, mem); noteKeys(best, mem);
			return true;
		}
		var ng = { root: rt, posts: mem.slice(), firstT: firstT, lastT: lastT, who: {}, keys: {} };
		groups.push(ng);
		notePosters(ng, mem); noteKeys(ng, mem);
		return true;
	}
	for (i = 0; i < roots.length; i++) place(roots[i]);
	var j, q;
	for (i = 0; i < groups.length; i++) {
		var gr = groups[i];
		if (!convoIsReply(gr.root.subject)) continue;
		var ks2 = keysOf(gr.root.subject), to2 = nameOf(gr.root.to), into = null, intoWho = null;
		for (q = 0; q < ks2.length; q++) {
			var l2 = bySubj[ks2[q]] || [];
			for (var c = 0; c < l2.length; c++) {
				var o = l2[c];
				if (o == gr || o.merged || convoIsReply(o.root.subject) || gap(o, gr.root.t) >= WIN) continue;
				var w2 = o.who[to2] || null;
				if (!into || (w2 && !intoWho) || (!!w2 == !!intoWho && gap(o, gr.root.t) < gap(into, gr.root.t))) { into = o; intoWho = w2; }
			}
		}
		if (!into) continue;
		par[gr.root.number] = (intoWho || into.root).number; how[gr.root.number] = "subject";
		into.posts = into.posts.concat(gr.posts);
		notePosters(into, gr.posts);
		if (gr.lastT > into.lastT) into.lastT = gr.lastT;
		if (gr.firstT < into.firstT) into.firstT = gr.firstT;
		gr.merged = true;
	}
	groups = groups.filter(function (g) { return !g.merged; });
	var info = {}, threads = [];
	for (i = 0; i < groups.length; i++) {
		var thr = { root: groups[i].root, posts: groups[i].posts.sort(function (a, b) { return a.number - b.number; }), last: groups[i].root, newCount: 0, info: info };
		for (var k = 0; k < thr.posts.length; k++) {
			var p = thr.posts[k];
			info[p.number] = { thread: thr, parent: par[p.number], how: how[p.number], kids: [] };
			if (p.t > thr.last.t || (p.t == thr.last.t && p.number > thr.last.number)) thr.last = p;
			if (scanPtr && p.number > scanPtr) thr.newCount++;
		}
		threads.push(thr);
	}
	for (n in info) if (info[n].parent) info[info[n].parent].kids.push(Number(n));
	threads.sort(function (a, b) { return b.last.t - a.last.t || b.last.number - a.last.number; });
	return threads;
}

var CONVO_MAX_INDENT = 6;

// Posts of one thread in reply order (depth-first, replies oldest first): [{hdr, depth, indent, parent, how}]
// depth = real reply depth. indent = what the screen shows: it only grows where the conversation branches
// (a parent with 2+ replies), so a long one-on-one back-and-forth stays in one column.
function convoFlatten(thr) {
	var out = [], info = thr.info, byNum = {};
	for (var i = 0; i < thr.posts.length; i++) byNum[thr.posts[i].number] = thr.posts[i];
	var stack = [[thr.root.number, 0, 0]];   // explicit stack: a 135-post chain is 135 levels deep
	while (stack.length) {
		var top = stack.pop(), n = top[0], d = top[1], ind = top[2];
		out.push({ hdr: byNum[n], depth: d, indent: Math.min(ind, CONVO_MAX_INDENT), parent: info[n].parent, how: info[n].how });
		var kids = info[n].kids.slice().sort(function (a, b) { return byNum[a].t - byNum[b].t || a - b; });
		var kidInd = kids.length > 1 ? ind + 1 : ind;
		for (var k = kids.length - 1; k >= 0; k--) stack.push([kids[k], d + 1, kidInd]);
	}
	return out;
}

// Visible text of a line (colour codes removed).
function convoVis(s) { return String(s || "").replace(/\x01./g, ""); }

// ANSI colour (SGR "ESC[..m") -> Synchronet Ctrl-A colour codes.
var CONVO_FG = "krgybmcw";
function convoSgr(params) {
	var out = "", ps = params === "" ? ["0"] : params.split(";");
	for (var i = 0; i < ps.length; i++) {
		var n = parseInt(ps[i], 10);
		if (isNaN(n) || n == 0 || n == 22 || n == 39) out += "\x01n";
		else if (n == 1) out += "\x01h";
		else if (n == 5 || n == 6) out += "\x01i";
		else if (n >= 30 && n <= 37) out += "\x01" + CONVO_FG[n - 30];
		else if (n >= 40 && n <= 47) out += "\x01" + (n - 40);
		else if (n == 49) out += "\x010";
		else if (n >= 90 && n <= 97) out += "\x01h\x01" + CONVO_FG[n - 90];
	}
	return out;
}

// Pipe colour codes (Renegade, Mystic, ViSiON/3: |00-|15 text, |16-|23 background) -> Ctrl-A colour codes. A new text
// colour keeps the background, also one set by a Ctrl-A code before it. Other |nn stay as text.
var CONVO_PIPE = "kbgcrmyw";
function convoPipe(s) {
	var bg = "";
	return s.replace(/\x01(.)|\|([01]\d|2[0-3])/g, function (m, c, n) {
		if (c) { if (c == "n") bg = ""; else if (/[0-7]/.test(c)) bg = m; return m; }
		n = parseInt(n, 10);
		if (n > 15) return bg = "\x01" + CONVO_FG.indexOf(CONVO_PIPE.charAt(n - 16));
		return "\x01n" + bg + (n > 7 ? "\x01h" : "") + "\x01" + CONVO_PIPE.charAt(n % 8);
	});
}

// Trailing white space off, in linear time: /\s+$/ goes quadratic on a long run that has something after it.
function convoTrimEnd(s) { var n = s.length; while (n > 0 && /\s/.test(s.charAt(n - 1))) n--; return s.substr(0, n); }

// The same for a line with colour codes: blanks before or between its last codes go, the codes stay. Blanks on a background colour stay.
function convoTrimLine(s) {
	var n = s.length;
	while (n > 0) {
		if (n > 1 && s.charAt(n - 2) == "\x01") n -= 2;
		else if (/\s/.test(s.charAt(n - 1))) n--;
		else break;
	}
	var end = s.substr(n);
	return /\x01[1-7]/.test(convoActive(s.substr(0, n)) + end) ? convoTrimEnd(s) : s.substr(0, n) + end.replace(/\s/g, "");
}

// Message text -> CP437 lines that keep the post's COLOURS (Ctrl-A colour codes; ANSI and pipe colours converted) but nothing
// else: no cursor moves, clears, pauses or other control codes. Tabs expanded, blank runs collapsed. Colours carry
// over line ends the way the BBS shows them, so each line starts with the colour in effect.
function convoCleanBody(text, isUtf8) {
	var s = String(text || "");
	if (isUtf8) { try { s = utf8_decode(s); } catch (e) { } }
	s = s.replace(/\x1b\[([0-9;]*)m/g, function (m, p) { return convoSgr(p); });
	s = s.replace(/\x1b\[[0-9;?]*[ -\/]*[@-~]/g, "").replace(/\x1b./g, "");
	s = s.replace(/\x01(.)/g, function (m, c) { return /[nhikrgybmcw0-7]/i.test(c) ? "\x01" + c.toLowerCase() : ""; });
	s = convoPipe(s);
	s = s.replace(/\t/g, "   ").replace(/\r\n|\n\r|\r/g, "\n");
	s = s.replace(/[\x00\x02-\x08\x0b-\x1f\x7f]/g, "").replace(/\x01(?=\n|$)/g, "");
	var raw = s.split("\n"), lines = [], blank = 0, state = "";
	for (var i = 0; i < raw.length; i++) {
		var vis = convoTrimEnd(convoVis(raw[i]));
		if (!vis) { if (lines.length && ++blank <= 1) lines.push(""); }
		else { blank = 0; lines.push(convoTrimLine(state + raw[i])); }
		var codes = raw[i].match(/\x01./g) || [];
		for (var k = 0; k < codes.length; k++) state = codes[k] == "\x01n" ? "" : (state + codes[k]).slice(-12);
	}
	while (lines.length && !lines[lines.length - 1]) lines.pop();
	return lines;
}

// Colour codes in effect at the end of s (since the last reset).
function convoActive(s) {
	var codes = String(s).match(/\x01./g) || [], st = "";
	for (var i = 0; i < codes.length; i++) st = codes[i] == "\x01n" ? "" : (st + codes[i]).slice(-12);
	return st;
}

// The quote prefix of a line: "> ", "AB> ", also nested ("> > ", " AB> CD> "); "" without one.
function convoQuotePrefix(line) { return (convoVis(line).match(/^(?:\s*[A-Za-z]{0,3}>)+\s*/) || [""])[0]; }
// A line without its first n visible characters; colour codes stay.
function convoSkip(line, n) {
	for (var i = 0, codes = ""; i < line.length; i++) {
		if (line.charAt(i) == "\x01") { codes += line.substr(i++, 2); continue; }
		if (n-- <= 0) break;
	}
	return codes + line.substr(i);
}
// Paragraphs whose lines are too wide for width become one line each, so that wrapping gives an even paragraph instead of a
// leftover word or two under every line. Only line breaks an 80-column editor made go: the next line is plain text at the same quote level,
// and its first word had no room on this line. Lists, headings, indented lines, tables, drawings, tear lines and short lines stay.
var CONVO_AUTHOR_WIDTH = 80;
function convoJoin(lines, width) {
	function read(line) {
		var pre = convoQuotePrefix(line), all = convoTrimEnd(convoVis(line));
		return { pre: pre, level: pre.replace(/\s/g, ""), text: all.substr(pre.length), len: all.length };
	}
	function plain(l) { return l.len <= CONVO_AUTHOR_WIDTH && !/\S {3,}\S|[\xB0-\xDF]/.test(l.text); }
	for (var i = 0, out = []; i < lines.length; i++) {
		var line = convoTrimEnd(lines[i]), last = read(line), widest = last.len;
		if (last.len > width && plain(last)) for (; i + 1 < lines.length; i++) {
			var next = read(lines[i + 1]);
			if (!plain(next) || next.level != last.level || (!next.level && /^\s/.test(next.text))) break;
			if (!/^["'(\[$]?[A-Za-z0-9\x80-\xA5]/.test(next.text) || /^\(?\w{1,3}[.)]\s|^\w+( \w+)?:$/.test(next.text)) break;     // "1. ", "a) ", "Log Message:"
			if (last.len + 1 + next.text.split(" ")[0].length <= widest) break;                                     // the author's own line break
			line += " " + convoTrimEnd(convoSkip(lines[i + 1], next.pre.length));
			last = next; widest = Math.max(widest, last.len);
		}
		out.push(line);
	}
	return out;
}

// Word-wrap lines to width, counting only visible characters. Keeps quote prefixes ("> ", "AB> ") and the colour
// in effect on wrapped continuation lines.
// The first `narrow` rows can be only `room` wide (text beside a picture).
function convoWrap(lines, width, narrow, room) {
	var out = [];
	width = Math.max(1, width);
	for (var i = 0; i < lines.length; i++) {
		var line = convoTrimEnd(lines[i]), w = out.length < narrow ? room : width;
		if (convoVis(line).length <= w) { out.push(line); continue; }
		var pre = convoQuotePrefix(line), lead = "", pos = 0;
		if (pre.length >= w / 2) pre = "";
		for (;;) {
			// where to cut: the last space at or before visible column w, else hard at w; hard < 0: the rest fits
			var v = lead ? pre.length : 0, cut = -1, hard = -1;
			w = out.length < narrow ? room : width;
			for (var j = pos; j < line.length; j++) {
				if (line.charAt(j) == "\x01") { j++; continue; }
				if (v == w) { hard = j; break; }
				if (line.charAt(j) == " " && v > pre.length) cut = j;
				v++;
			}
			var head = convoTrimEnd(lead + (hard < 0 ? line.substr(pos) : line.substring(pos, cut < 0 ? hard : cut)));
			if (hard >= 0 || convoVis(head).length) out.push(head);
			if (hard < 0) break;
			lead = convoActive(head) + pre;
			for (pos = cut < 0 ? hard : cut; /\s/.test(line.charAt(pos)); pos++);
		}
	}
	return out;
}

// ANSI art (shown full-screen with the BBS's own ANSI display, not word-wrapped): cursor-movement codes, an
// "[ANSI]" subject with any ANSI code, line or block character in the text (a plain reply to art keeps its subject), or lots of colour codes together with lots of block characters.
function convoIsArt(text, subject, isUtf8) {
	var s = String(text || "");
	if (isUtf8) { try { s = utf8_decode(s); } catch (e) { } }
	if (/^\s*\[ansi\]/i.test(String(subject || "")) && /[\x1b\xB0-\xDF]/.test(s)) return true;
	if (/\x1b\[[0-9;]*[ABCDHfJsu]/.test(s)) return true;
	var colours = (s.match(/\x1b\[[0-9;]*m/g) || []).length + (s.match(/\x01[krgybmcw0-7]/gi) || []).length;
	var blocks = (s.match(/[\xB0-\xB2\xDB-\xDF]/g) || []).length;
	return colours >= 30 && blocks >= 20;
}

// Drop the reply header most editors put at the top of a reply, and its quoted copies:
//    Re: <subject>
//    By: <from> to <to> on <date>
// (also "> Re:" / "MR> By:"), plus the blank line right after it. Only a "Re:" line directly followed by a
// matching "By: ... to ... on ..." line goes, so ordinary text starting with "By:" stays. The conversation view
// already shows who, to whom and when; the full-screen view keeps the lines.
var CONVO_RE_LINE = /^\s*([A-Za-z]{0,3}>\s*)*Re:\s/i;
var CONVO_BY_LINE = /^\s*([A-Za-z]{0,3}>\s*)*By:\s.+\sto\s.+\son\s/i;
function convoStripReplyHeader(lines) {
	var out = [], i = 0;
	while (i < lines.length) {
		if (CONVO_RE_LINE.test(convoVis(lines[i])) && i + 1 < lines.length && CONVO_BY_LINE.test(convoVis(lines[i + 1]))) {
			i += 2;
			if (i < lines.length && /^\s*([A-Za-z]{0,3}>\s*)*$/.test(convoVis(lines[i]))) i++;   // blank (or bare ">") after it
			continue;
		}
		out.push(lines[i++]);
	}
	while (out.length && !convoVis(out[0]).trim()) out.shift();
	return out;
}

function convoIsQuote(line) { return /^\s*([A-Za-z]{0,3}|-)>/.test(convoVis(line)); }

// Date for lists: "10/28" this year, "10/28/25" older.
function convoShortDate(t) {
	var now = new Date(), d = new Date(t * 1000);
	return d.getFullYear() == now.getFullYear() ? strftime("%m/%d", t) : strftime("%m/%d/%y", t);
}

// ---------- Read tracking ----------
// Synchronet keeps ONE marker per area per user (scan_ptr = "read up to #N"). Conversations aren't in number
// order, so the reader also keeps its own list of posts read ABOVE that marker, one small JSON file per user in
// data/convo/ (local to this BBS, never sent to the networks). A post is read if number <= marker or it's in the
// list. On leaving a conversation, convoAdvancePtr() moves the marker up past every post that is read (or deleted /
// a vote), stopping at the first unread one, and drops list entries the marker now covers.
var CONVO_READ_DIR = system.data_dir + "convo/";

function ConvoReads(userNum) {
	this.file = CONVO_READ_DIR + format("%04u.json", userNum);
	this.sets = {};
	this.dirty = false;
	var f = new File(this.file);
	if (f.exists && f.open("r")) {
		try {
			var o = JSON.parse(f.read()) || {};
			for (var code in o) {
				var s = {};
				for (var i = 0; i < o[code].length; i++) s[o[code][i]] = true;
				this.sets[code] = s;
			}
		} catch (e) { log(LOG_WARNING, "Conversations: unreadable " + this.file + ": " + e); }
		f.close();
	}
}
ConvoReads.prototype.isRead = function (code, n, ptr) {
	return n <= ptr || !!(this.sets[code] && this.sets[code][n]);
};
ConvoReads.prototype.mark = function (code, n, ptr) {
	if (this.isRead(code, n, ptr)) return false;
	(this.sets[code] || (this.sets[code] = {}))[n] = true;
	this.dirty = true;
	return true;
};
// New marker value for a sub: walk the posts above ptr in number order while they're read. Returns >= ptr.
ConvoReads.prototype.advance = function (code, ptr) {
	var set = this.sets[code];
	if (!set) return ptr;
	var mb = new MsgBase(code);
	if (!mb.open()) return ptr;
	var nums = [], newPtr = ptr;
	for (var i = mb.total_msgs - 1; i >= 0 && nums.length < 20000; i--) {
		var ix = mb.get_msg_index(true, i);   // votes come back null: they never block the marker
		if (!ix) continue;
		if (ix.number <= ptr) break;
		nums.push(ix);
	}
	mb.close();
	if (i >= 0 && nums.length >= 20000) return ptr;   // older unread posts were not looked at: the marker must not jump them
	for (var k = nums.length - 1; k >= 0; k--) {
		var x = nums[k];
		if (!(x.attr & MSG_DELETE) && !set[x.number]) break;
		newPtr = x.number;
	}
	if (newPtr > ptr) {
		for (var n in set) if (Number(n) <= newPtr) delete set[n];
		this.dirty = true;
	}
	return newPtr;
};
ConvoReads.prototype.save = function () {
	if (!this.dirty) return true;
	var o = {}, any = false;
	for (var code in this.sets) {
		var a = [];
		for (var n in this.sets[code]) a.push(Number(n));
		if (a.length) { o[code] = a.sort(function (x, y) { return x - y; }); any = true; }
	}
	mkpath(CONVO_READ_DIR);
	var f = new File(this.file);
	if (!any) { if (f.exists) f.remove(); this.dirty = false; return true; }
	if (!f.open("w")) { log(LOG_ERR, "Conversations: can't write " + this.file); return false; }
	f.write(JSON.stringify(o));
	f.close();
	this.dirty = false;
	return true;
};

// ---------- ANSI art -> screen lines ----------
// A small ANSI screen: plays the post's codes (cursor moves, colours, clears, Synchronet Ctrl-A colours) onto an
// 80-column grid, then turns each grid row into a line of Ctrl-A colour codes the reader can show and scroll like
// any other text. Same rules as tools/ansi2html_screen.py (the web-score converter), ported to JS.
var CONVO_ART_W = 80, CONVO_ART_MAX_ROWS = 1000;
// dos: draw as the art was made, on a DOS screen. A full row moves the cursor down at once, so a line end after it skips a row, and
// control characters are pictures there (hearts, arrows): a look-alike goes out, as a terminal would act on the real one.
var CONVO_DOS_PICS = " @@v\xFE++\xF9\xFEoomf n*><|!PS\xDC|^v  L-^v";
function convoAnsiRender(text, isUtf8, dos) {
	var s = String(text || "");
	if (isUtf8) { try { s = utf8_decode(s); } catch (e) { } }
	var DEF = [7, 0, false, false, false];           // fg, bg, bold, blink, reverse
	var rows = [], r = 0, c = 0, origin = 0, attr = DEF.slice(), saved = [0, 0];
	function row(n) { while (rows.length <= n) rows.push([]); return rows[n]; }
	function put(ch) {
		if (c >= CONVO_ART_W) { c = 0; r++; }
		if (r >= CONVO_ART_MAX_ROWS) return;
		var rw = row(r);
		while (rw.length <= c) rw.push(null);
		rw[c++] = [ch, attr.slice()];
		if (dos && c >= CONVO_ART_W) { c = 0; r++; }
	}
	function hasText() {
		for (var i = origin; i < rows.length; i++) for (var j = 0; j < rows[i].length; j++) if (rows[i][j] && rows[i][j][0] != " ") return true;
		return false;
	}
	function sgr(ps) {
		if (!ps.length) ps = [0];
		for (var i = 0; i < ps.length; i++) {
			var p = ps[i];
			if (p == 0) attr = DEF.slice();
			else if (p == 1) attr[2] = true;
			else if (p == 2 || p == 22) attr[2] = false;
			else if (p == 5 || p == 6) attr[3] = true;
			else if (p == 25) attr[3] = false;
			else if (p == 7) attr[4] = true;
			else if (p == 27) attr[4] = false;
			else if (p >= 30 && p <= 37) attr[0] = p - 30;
			else if (p == 39) attr[0] = DEF[0];
			else if (p >= 40 && p <= 47) attr[1] = p - 40;
			else if (p == 49) attr[1] = DEF[1];
			else if (p >= 90 && p <= 97) { attr[0] = p - 90; attr[2] = true; }
			else if (p >= 100 && p <= 107) attr[1] = p - 100;
		}
	}
	function ctrlA(ch) {                           // Synchronet colour codes inside art
		var k = ch.toLowerCase(), i = CONVO_FG.indexOf(k);
		if (k == "n") attr = DEF.slice();
		else if (k == "h") attr[2] = true;
		else if (k == "i") attr[3] = true;
		else if (i >= 0) attr[0] = i;
		else if (k >= "0" && k <= "7") attr[1] = k.charCodeAt(0) - 48;
		else if (k == "l") { if (hasText()) origin = rows.length; r = origin; c = 0; }
	}
	for (var i = 0; i < s.length; i++) {
		var ch = s.charAt(i), code = s.charCodeAt(i);
		if (ch == "\x1b" && s.charAt(i + 1) == "[") {
			var j = i + 2, priv = /[?=<>]/.test(s.charAt(j));
			if (priv) j++;
			var p0 = j;
			while (j < s.length && /[0-9;:]/.test(s.charAt(j))) j++;
			var raw = s.substring(p0, j);
			while (j < s.length && s.charCodeAt(j) >= 0x20 && s.charCodeAt(j) <= 0x2f) j++;
			if (j >= s.length) break;
			if (s.charAt(j) == "\x1b") { i = j - 1; continue; }   // a half-made code: the next ESC starts a new one
			var fin = s.charAt(j), ps = raw === "" ? [] : raw.replace(/:/g, ";").split(";").map(function (x) { return /^\d+$/.test(x) ? Math.min(parseInt(x, 10), 99999) : 0; });
			i = j;
			if (priv) continue;
			var n = ps.length && ps[0] ? ps[0] : 1;
			if (fin == "H" || fin == "f") { r = origin + ((ps[0] || 1) - 1); c = Math.min((ps[1] || 1) - 1, CONVO_ART_W - 1); }
			else if (fin == "A") r = Math.max(origin, r - n);
			else if (fin == "B") r += n;
			else if (fin == "C") c = Math.min(c + n, CONVO_ART_W - 1);
			else if (fin == "D") c = Math.max(0, c - n);
			else if (fin == "m") sgr(ps);
			else if (fin == "s") saved = [r, c];
			else if (fin == "u") { r = saved[0]; c = saved[1]; }
			else if (fin == "K") {
				var rw = row(r), mode = ps.length ? ps[0] : 0;
				var lo = mode == 0 ? c : 0, hi = mode == 1 ? c + 1 : rw.length;
				for (var x = lo; x < Math.min(hi, rw.length); x++) rw[x] = null;
			} else if (fin == "J" && (ps.length ? ps[0] : 0) == 2) { if (hasText()) origin = rows.length; r = origin; c = 0; }
			if (r >= CONVO_ART_MAX_ROWS) break;         // past the last row is the end, or a clear would build every row on the way, and a row too big to hold could come back as NaN
			continue;
		}
		if (ch == "\x1b") continue;
		if (ch == "\x01" && !dos) { if (s.charAt(i + 1) != "\x1b") ctrlA(s.charAt(++i)); continue; }   // an ESC is never a Ctrl-A's letter
		if (ch == "|" && !dos && /^\|([01]\d|2[0-3])/.test(s.substr(i, 3))) {     // a pipe colour code
			var pn = parseInt(s.substr(i + 1, 2), 10), pc = CONVO_FG.indexOf(CONVO_PIPE.charAt(pn % 8));
			if (pn > 15) attr[1] = pc; else { attr[0] = pc; attr[2] = pn > 7; }
			i += 2;
			continue;
		}
		if (ch == "\x1a") break;                   // Ctrl-Z: end of art (a SAUCE record may follow)
		if (ch == "\r") c = 0;
		else if (ch == "\n") { r++; c = 0; }
		else if (ch == "\t") c = Math.min((Math.floor(c / 8) + 1) * 8, CONVO_ART_W - 1);
		else if (code >= 0x20 && code != 0x7f) put(ch);
		else if (dos) put(CONVO_DOS_PICS.charAt(code) || " ");
		if (r >= CONVO_ART_MAX_ROWS) break;
	}
	// grid -> lines of Ctrl-A colour codes; trailing plain spaces trimmed; blank rows at the end dropped
	var out = [];
	for (var y = 0; y < rows.length; y++) {
		var rw = rows[y], end = rw.length;
		while (end > 0 && (!rw[end - 1] || (rw[end - 1][0] == " " && !rw[end - 1][1][1] && !rw[end - 1][1][4]))) end--;
		var line = "", last = "";
		for (var x = 0; x < end; x++) {
			var cell = rw[x] || [" ", DEF], a = cell[1], fg = a[4] ? a[1] : a[0], bg = a[4] ? a[0] : a[1];
			var code2 = "\x01n" + (a[2] ? "\x01h" : "") + (a[3] ? "\x01i" : "") + "\x01" + CONVO_FG.charAt(fg) + (bg ? "\x01" + bg : "");
			if (code2 != last) { line += code2; last = code2; }
			line += cell[0];
		}
		out.push(line);
	}
	while (out.length && !convoVis(out[out.length - 1]).replace(/\s+$/, "")) out.pop();
	return out;
}
