// Conversations — a threaded message reader for Convolution BBS (Synchronet 3.21, started by /R in the stock shell and by R and L in the Convolution shell (shell/convosh.js)).
// Networks -> areas -> conversations (one row per thread) -> the thread, posts in reply order.
// Prototype. R / N post through Synchronet's own bbs.post_msg (see postMessage). A post is marked read when it gets the highlight (reader's own list in data/convo/),
// and Synchronet's new-message marker is moved up on leaving a conversation (see ConvoReads in convo_lib.js).
// Screen floor: 80x24, CP437, 16 colours. Nothing below 0x20 is printed (terminals act on those bytes).
"use strict";
require("sbbsdefs.js", "SS_PAUSEOFF");
require("key_defs.js", "KEY_UP");
// The Convolution shell loads this into its own scope as the Messages tab: the top rows are then the shell's. See convo_shell.js.
var SHELL = typeof convoShell == "undefined" ? null : convoShell;
var TOP = SHELL ? 2 : 0;
var HOME = SHELL ? SHELL.home : js.exec_dir;
load(HOME + "convo_lib.js");
load(HOME + "convo_ui.js");
// max_posts in [threaded-shell] of modopts.ini; read as text, so "10,000" is refused (the default applies) and not taken as 10
var MAX_POSTS = load({}, "modopts.js", "threaded-shell", "max_posts", "");
MAX_POSTS = /^\s*[1-9]\d*\s*$/.test(String(MAX_POSTS)) ? Number(MAX_POSTS) : CONVO_MAX_POSTS;

var VERSION = "0.9 (prototype: themes, reply, ANSI, marks read, shell tab)";
load(HOME + "convo_themes.js");
if (SHELL) load(HOME + "convo_edit.js");
var C = {}, THEME = null;
function applyTheme(t) {
	THEME = t;
	for (var k in t.c) C[k] = t.c[k];
}
applyTheme(convolutionUserTheme());

// ONE key table: the key row and the ? help both come from it.
var KEYS = {
	list:   [["Up/Dn", "move", "Move the highlight"], ["Enter", "open", "Open the highlighted line"],
	         ["PgUp/PgDn", "page", "Page up / down (Home / End jump to the ends)"],
	         ["Esc", "back", "Go back one level"], ["F2", "theme", "Choose a colour theme, saved for you (T too)"], ["F1", "help", "Show this help (? too)"], ["Q", "quit", "Leave Conversations"]],
	areas:  [["Up/Dn", "move", "Move the highlight"], ["Enter", "open", "Open the highlighted area"],
	         ["A", "all areas", "Show / hide areas with no posts"],
	         ["PgUp/PgDn", "page", "Page up / down (Home / End jump to the ends)"],
	         ["Esc", "back", "Go back one level"], ["F2", "theme", "Choose a colour theme, saved for you (T too)"], ["F1", "help", "Show this help (? too)"], ["Q", "quit", "Leave Conversations"]],
	threads: [["Up/Dn", "move", "Move the highlight"], ["Enter", "open", "Open the highlighted conversation"],
	         ["N", "new", "Start a new conversation in this area", "post"],
	         ["PgUp/PgDn", "page", "Page up / down (Home / End jump to the ends)"],
	         ["Esc", "back", "Go back one level"], ["F2", "theme", "Choose a colour theme, saved for you (T too)"], ["F1", "help", "Show this help (? too)"], ["Q", "quit", "Leave Conversations"]],
	thread: [["Up/Dn", "scroll", "Scroll a line; the highlight is on the post you have scrolled to"],
	         ["Lt/Rt", "older/newer", "Open the older (Left) / newer (Right) conversation in this area"],
	         ["PgUp/PgDn", "scroll", "Scroll 5 lines (Home / End jump to the ends)"],
	         ["Enter", "read", "Read the focused post full-screen"],
	         ["R", "reply", "Reply to the focused post (your own editor opens)", "post"],
	         ["N", "new", "Start a new conversation in this area", "post"],
	         ["Esc", "back", "Back to the conversation list"], ["F2", "theme", "Choose a colour theme, saved for you (T too)"], ["F1", "help", "Show this help (? too)"], ["Q", "quit", "Leave Conversations"]],
	post:   [["Up/Dn", "scroll", "Scroll the post a line (PgUp / PgDn 5 lines, Home / End)"],
	         ["Lt/Rt", "prev/next", "Previous / next post in this conversation"],
	         ["Esc", "back", "Back to the conversation"], ["F2", "theme", "Choose a colour theme, saved for you (T too)"], ["F1", "help", "Show this help (? too)"], ["Q", "quit", "Leave Conversations"]]
};

if (SHELL) for (var set in KEYS) {
	KEYS[set].splice(KEYS[set].length - 1, 0, ["[ ]", "tabs", "Previous / next tab; you keep your place here"]);
	KEYS[set][KEYS[set].length - 1] = ["Q", "back", "Go back one level"];
}

var quit = false;
// Keys of a set; entries marked "post" only when the caller may post here.
function keysFor(set, canPost) {
	return KEYS[set].filter(function (k) { return k[3] != "post" || canPost; });
}
// Bottom key row: "F1 help" first on the left; Up/Dn left out (obvious; still in the ? help).
function keyRow(set, canPost) {
	var s = "", plain = 0, w = W() - 1, all = keysFor(set, canPost), k = [];
	for (var i = 0; i < all.length; i++) if (all[i][0] == "F1") k.push(all[i]);
	for (var i = 0; i < all.length; i++) if (all[i][0] != "F1" && all[i][0] != "Up/Dn") k.push(all[i]);
	for (var i = 0; i < k.length; i++) {
		var part = " " + k[i][0] + " " + k[i][1] + " ";
		if (plain + part.length > w) break;
		s += C.hot + " " + k[i][0] + C.keys + " " + k[i][1] + " ";
		plain += part.length;
	}
	put(H(), s + C.keys + convoRepeat(" ", w - plain));
}

function showHelp(set, canPost) {
	var k = keysFor(set, canPost), lines = [];
	for (var i = 0; i < k.length; i++) lines.push([k[i][0], k[i][2]]);
	convolutionPopup(C, "Conversations v" + VERSION.split(" ")[0] + " help", lines, [["Any key", "closes"]]);
	getKey();
}

function getKey() {
	if (quit || js.terminated || !bbs.online) { quit = true; return ""; }
	var k = SHELL ? shellKey() : console.getkey(K_NOSPIN | K_NOCRLF);
	if (!SHELL && k == "\x1b") k = escapeKey();   // else F1 would read as Esc and go back a level
	if (k == "F1") k = "?";
	if (k == "F2" && !themeOpen) { themePicker(); return ""; }
	if (js.terminated || !bbs.online) quit = true;
	if ((k == "t" || k == "T") && !themeOpen) { themePicker(); return ""; }
	if (SHELL && (k == "[" || k == "]") && !themeOpen) {
		SHELL.away(k);
		syncTheme();
		if (SHELL.done()) quit = true;
		return "";
	}
	return k;
}
// In the shell, games and chat keep running while this waits for a key.
var artOpen = false;
function shellKey() {
	if (!artOpen) SHELL.tabs();
	var k = "";
	while (k === "" && bbs.online && !js.terminated) {
		SHELL.pump();
		if (SHELL.dirty) {                    // a shell pop-up was over this screen: "" has the caller draw it again
			SHELL.dirty = false;
			return "";
		}
		k = console.inkey(K_NOSPIN | K_NOCRLF, 20);
	}
	SHELL.touch();
	return k == "\x1b" ? escapeKey() : k;
}
// T or F2 anywhere: pick a colour theme. Up/Dn previews it live, Enter saves it for this caller (userprops, shared with
// the shell), Esc puts the old one back.
var themeOpen = false;
function themePicker() {
	themeOpen = true;
	try {
		convolutionThemePicker(THEME.key, function (t) {
			applyTheme(t);
			if (SHELL) { SHELL.theme(t); SHELL.tabs(); }
		}, function () {
			var k = getKey();
			return quit ? "ESC" : k == KEY_UP ? "UP" : k == KEY_DOWN ? "DOWN" : k == "\r" ? "ENTER" : k == "\x1b" || k == "t" || k == "T" || k == "q" || k == "Q" ? "ESC" : "";
		});
	} finally { themeOpen = false; }
}
// The theme may have changed on another tab while this was waiting.
function syncTheme() {
	if (SHELL && SHELL.themeKey() != THEME.key) applyTheme(convolutionTheme(SHELL.themeKey()));
}

// One list row: the mark and name (dim once everything in it is read), then the columns [colour, text], a blank before each.
// The selected row is one bar in its own colour.
function listCells(w, sel, fresh, name, cols) {
	var tail = "", used = 2;
	cols.forEach(function (c) { tail += (sel ? "" : c[0]) + " " + c[1]; used += 1 + c[1].length; });
	return (fresh ? (sel ? "" : C.newMark) + "\xFE " : "  ") + (sel ? "" : fresh ? C.row : C.dim) + fit(name, w - 1 - used) + tail;
}
// Generic lightbar list. opts: {crumbs, items, row(item, width, selected) -> string, enter(idx), empty,
// header(width), keys (key set name, default "list"), canPost, onKey(key, idx)}.
// Returns when Esc (or Q) is pressed, or "reload" when enter()/onKey() return "reload".
// Keeps opts.sel / opts.top so a list comes back where it was.
function listLoop(opts) {
	while (!quit) {
		listDraw(opts);
		var set = opts.keys || "list", n = opts.items.length;
		keyRow(set, opts.canPost);
		var k = getKey();
		if (listMove(opts, k)) continue;
		switch (k) {
			case "\r": if (n && opts.enter(opts.sel) == "reload") return "reload"; break;
			case "\x1b": if (SHELL && !opts.crumbs.length) break; return;   // in the shell the top list stays; tabs leave it
			case "?": showHelp(set, opts.canPost); break;
			case "q": case "Q":
				if (SHELL) { if (opts.crumbs.length) return; break; }
				quit = true;
				return;
			default: if (opts.onKey && opts.onKey(k, opts.sel) == "reload") return "reload";
		}
	}
}

// ---------- Networks ----------
// Per network: areas that have posts, unread posts (capped per area, like the area list) and the newest post date.
function groupStats(it) {
	var areas = 0, fresh = 0, last = 0;
	for (var s = 0; s < it.subs.length; s++) {
		var mb = new MsgBase(it.subs[s].code);
		if (!mb.open()) continue;
		if (mb.total_msgs) {
			areas++;
			fresh += countUnread(mb, it.subs[s].code);
			var t = newestTime(mb);
			if (t > last) last = t;
		}
		mb.close();
	}
	it.areas = areas; it.fresh = fresh; it.last = last;
}
function readableGroup(grp) {
	return { grp: grp, subs: grp.sub_list.filter(function (sub) { return sub.can_read; }) };
}
function groupScreen() {
	var items = [];
	for (var g = 0; g < msg_area.grp_list.length; g++) {
		var it = readableGroup(msg_area.grp_list[g]);
		if (it.subs.length) items.push(it);
	}
	status("Loading message areas ...");
	for (var i = 0; i < items.length; i++) groupStats(items[i]);
	listLoop({
		crumbs: [], items: items, empty: "No message areas you can read.",
		header: function (w) { var t = rfit("areas", 6) + " " + rfit("new", 6) + "  " + fit("latest", 8); return "  " + fit("Network", w - 4 - t.length) + " " + t; },
		row: function (it, w, sel) {
			var d = clean(it.grp.description), name = clean(it.grp.name);
			if (d.toLowerCase() != name.toLowerCase()) name = fit(name, 16) + " " + d;
			var nw = it.fresh ? (it.fresh >= 10000 ? "9999+" : String(it.fresh)) : "";
			return listCells(w, sel, it.fresh, name, [[C.body, rfit(String(it.areas), 6)], [C.newMark, rfit(nw, 6)], [C.date, " " + fit(it.last ? convoShortDate(it.last) : "", 8)]]);
		},
		enter: function (i) { areaScreen(items[i]); groupStats(items[i]); }
	});
}

// ---------- Areas of one network ----------
function areaScreen(g) {
	status("Loading " + g.grp.name + " areas ...");
	var all = [];
	for (var s = 0; s < g.subs.length; s++) {
		var sub = g.subs[s], mb = new MsgBase(sub.code);
		if (!mb.open()) continue;
		var total = mb.total_msgs, last = 0, fresh = 0, ptr = msg_area.sub[sub.code].scan_ptr;
		if (total) {
			last = newestTime(mb);
			fresh = countUnread(mb, sub.code);
		}
		mb.close();
		all.push({ sub: sub, total: total, last: last, fresh: fresh });
	}
	// empty areas are hidden (Fidonet has dozens); A shows them, e.g. to start the first conversation in one
	function pick() { return all.filter(function (it) { return showAll || it.total; }); }
	var showAll = false, items = pick();
	var opts = {
		keys: "areas", onKey: function (k) {
			if (k != "a" && k != "A") return;
			var cur = opts.items[opts.sel];
			showAll = !showAll; items = opts.items = pick();
			opts.sel = Math.max(0, items.indexOf(cur));
		},
		crumbs: [g.grp.name], items: items, empty: "No posts in any " + g.grp.name + " area - A shows empty areas.",
		header: function (w) { var t = rfit("posts", 7) + " " + rfit("new", 5) + "  " + fit("latest", 8); return "  " + fit("Area", w - 4 - t.length) + " " + t; },
		row: function (it, w, sel) {
			var nw = it.fresh ? (it.fresh >= 1000 ? "999+" : String(it.fresh)) : "";
			return listCells(w, sel, it.fresh, it.sub.name, [[C.body, rfit(String(it.total), 7)], [C.newMark, rfit(nw, 5)], [C.date, " " + fit(it.last ? convoShortDate(it.last) : "", 8)]]);
		},
		enter: function (i) {
			threadListScreen(g, items[i]);
			var mb = new MsgBase(items[i].sub.code);
			if (mb.open()) { items[i].fresh = countUnread(mb, items[i].sub.code); items[i].total = mb.total_msgs; mb.close(); }
		}
	};
	listLoop(opts);
}

// Date of the newest real post in an open MsgBase (skips votes / deleted records at the end).
function newestTime(mb) {
	for (var b = mb.total_msgs - 1; b >= 0 && b >= mb.total_msgs - 50; b--) {
		var lh = mb.get_msg_header(true, b, false);
		if (lh && !(lh.attr & MSG_DELETE) && lh.type != MSG_TYPE_BALLOT && lh.type != MSG_TYPE_POLL_CLOSURE && lh.when_written_time) return convoTime(lh);
	}
	return 0;
}

// Unread posts in an open MsgBase, newest first, stopping at the marker (max 1000).
function countUnread(mb, code) {
	var ptr = msg_area.sub[code].scan_ptr, n = 0;
	for (var i = mb.total_msgs - 1; i >= 0 && n < 1000; i--) {
		var ix = mb.get_msg_index(true, i);
		if (!ix) continue;                       // a vote
		if (ix.number <= ptr) break;
		if (!(ix.attr & MSG_DELETE) && !reads.isRead(code, ix.number, ptr)) n++;
	}
	return n;
}
function recount(code, threads) {
	var ptr = msg_area.sub[code].scan_ptr;
	for (var i = 0; i < threads.length; i++) {
		var t = threads[i], n = 0;
		for (var j = 0; j < t.posts.length; j++) if (!reads.isRead(code, t.posts[j].number, ptr)) n++;
		t.newCount = n;
	}
}
// Leaving a conversation: move Synchronet's marker up past everything read, save the reader's list.
function syncReads(code) {
	var sub = msg_area.sub[code], ptr = sub.scan_ptr, np = reads.advance(code, ptr);
	if (np > ptr) {
		sub.scan_ptr = np;
		if (sub.last_read < np) sub.last_read = np;
	}
	reads.save();
}

// ---------- Conversations in one area ----------
// After R / N the area is reloaded and the conversation holding the new post opens with it highlighted.
function threadListScreen(g, a) {
	var code = a.sub.code, canPost = msg_area.sub[code].can_post, after = 0, opts = null, threads = [];
	function open(i) {
		while (!quit) {
			var r = threadScreen(g, a, threads[i], after, { newer: i > 0, older: i < threads.length - 1 });
			after = 0;
			recount(code, threads);
			if (r && r.posted) { after = r.posted; return "reload"; }
			if (r && r.move) { i += r.move; if (opts) opts.sel = i; continue; }   // Left / Right: next conversation
			return;
		}
	}
	function newConversation() {
		var n = postMessage(code, null);
		if (n) { after = n; return "reload"; }
	}
	function makeOpts(old) { return {
		sel: old ? old.sel : undefined, top: old ? old.top : undefined,
		keys: "threads", canPost: canPost,
		onKey: function (k) { if ((k == "n" || k == "N") && canPost) return newConversation(); },
		crumbs: [g.grp.name, a.sub.name], items: threads, empty: "No posts here.",
		header: function (w) { var t = rfit("re", 4) + " " + fit("last reply by", 16) + " " + fit("date", 8); return "  " + fit("Conversation", w - 4 - t.length) + " " + t; },
		row: function (t, w, sel) {
			var replies = t.posts.length - 1;
			return listCells(w, sel, t.newCount, t.root.subject || "(no subject)",
				[[C.body, rfit(replies ? String(replies) : "", 4)], [C.quote, fit(t.last.from, 16)], [C.date, fit(convoShortDate(t.last.t), 8)]]);
		},
		enter: open
	}; }
	while (!quit) {
		status("Loading " + a.sub.name + " ...");
		var hdrs = convoLoadHeaders(code, MAX_POSTS);
		if (!hdrs) { status("Can't open " + a.sub.name + " - press a key"); getKey(); return; }
		threads = convoBuildThreads(hdrs, 0);
		recount(code, threads);
		opts = makeOpts(opts);
		var reopen = -1;
		if (after) for (var t = 0; t < threads.length && reopen < 0; t++)
			for (var q = 0; q < threads[t].posts.length; q++) if (threads[t].posts[q].number == after) { reopen = t; break; }
		if (reopen >= 0) {              // just posted: show that conversation with the new post highlighted
			opts.sel = reopen;
			if (open(reopen) == "reload") continue;
		}
		if (listLoop(opts) != "reload") return;
	}
}

// ---------- One conversation ----------
function loadBodies(code, posts) {
	var mb = new MsgBase(code);
	if (!mb.open()) return false;
	for (var i = 0; i < posts.length; i++) {
		var h = posts[i].hdr;
		var raw = mb.get_msg_body(false, h.number, false, false, true);
		posts[i].art = convoIsArt(raw, h.subject, h.is_utf8);
		if (posts[i].art) {
			// ANSI art: drawn onto an 80-column grid and shown full-width inside the conversation; Enter still shows
			// the original exactly as posted with the BBS's own ANSI display
			posts[i].raw = raw;
			posts[i].lines = convoAnsiRender(raw, h.is_utf8);
			posts[i].full = [];
			continue;
		}
		posts[i].lines = convoStripReplyHeader(convoCleanBody(mb.get_msg_body(false, h.number, false, false, false), h.is_utf8));
		posts[i].full = convoCleanBody(raw, h.is_utf8);
		posts[i].avatar = avatarRows(h);
	}
	mb.close();
	return true;
}

function postHeader(p) {
	var h = p.hdr, s = C.from + clean(h.from);
	if (h.to && !/^all$/i.test(clean(h.to))) s += C.dim + " \xAF " + C.to + clean(h.to);
	return s + C.date + "  " + strftime("%b %d %Y %H:%M", p.hdr.t);
}

// ---------- Avatars (Synchronet's own library: 10 x 6 cells, local and network callers) ----------
var AVATAR_W = 10, AVATAR_H = 6, AVATAR_ROOM = AVATAR_W + 2;    // room = the picture and 2 blanks before it
// The avatar of a post's author as 6 rows of text with Ctrl-A colours, or null (none, switched off, anonymous post).
// The data comes from other systems: anything wrong with it means no picture, and no control character reaches the caller.
function avatarRows(h) {
	if (h.attr & MSG_ANONYMOUS) return null;
	try {
		if (!bbs.mods.avatar_lib) bbs.mods.avatar_lib = load({}, "avatar_lib.js");
		var lib = bbs.mods.avatar_lib;
		if (lib.options.enabled === false) return null;
		var a = lib.read(h.from_ext, h.from, h.from_net_addr, h.from_ext);     // as Synchronet's own message header does
		if (!lib.is_enabled(a)) return null;
		var bin = base64_decode(a.data);
		if (!bin || bin.length != lib.size) return null;
		if (typeof Graphic == "undefined") load("graphic.js");
		var g = new Graphic(AVATAR_W, AVATAR_H);
		g.BIN = bin;
		// no blinking; blanks for control characters (\x01A = a Ctrl-A as picture character)
		return g.MSG.replace(/\x01i/gi, "").replace(/\x01A/g, " ").replace(/[\x00\x02-\x09\x0b\x0c\x0e-\x1f\x7f\xff]/g, " ")
			.split("\x01N\r\n").slice(0, AVATAR_H);
	} catch (e) { log(LOG_WARNING, "convo: avatar of " + clean(h.from) + ": " + e); return null; }
}
// A text row with a row of the picture at its right end; the whole is width cells wide.
function beside(text, pic, width) {
	return text + "\x01n" + convoRepeat(" ", Math.max(0, width - AVATAR_W - convoVis(text).length)) + pic + "\x01n";
}
// The rows of a text post, with its avatar (if any) at the right, at the first line from where six rows leave room for it: at the top, or
// beside the author's own words under a wide quote; else beside the short end of a wrapped line, or below the text.
function bodyRows(p, width) {
	var lines = convoJoin(p.lines, width), wrapped = convoWrap(lines, width);
	if (!p.avatar) return wrapped;
	return avatarAt(lines, p.avatar, width, CONVO_AUTHOR_WIDTH) || avatarAt(wrapped, p.avatar, width, width) || wrapped.concat(rowsBeside([], 0, p.avatar, width));
}
function avatarAt(lines, avatar, width, whole) {
	for (var i = 0; i < lines.length; i++) {
		var rows = convoVis(lines[i]).trim() ? rowsBeside(lines, i, avatar, width, whole) : null;
		if (rows) return convoWrap(lines.slice(0, i), width).concat(rows);
	}
	return null;
}
// Lines from start on, with the picture at the right of their first six rows (blank ones are added to a short text), or null when the
// text needs that room. Lines as their author wrapped them stay whole, and so do long words (links); only lines
// longer than whole cells (80: no editor wrapped them) wrap.
function rowsBeside(lines, start, avatar, width, whole) {
	var rows = [], room = width - AVATAR_ROOM;
	for (var i = start; i < lines.length; i++) {
		var first = rows.length < AVATAR_H, len = convoVis(lines[i]).length;
		if (first && len > room && (len <= whole || convoVis(lines[i]).split(" ").some(function (word) { return word.length > room - convoQuotePrefix(lines[i]).length; }))) return null;
		rows = rows.concat(convoWrap([lines[i]], width, AVATAR_H - rows.length, room));     // a paragraph longer than the picture goes on at full width
	}
	while (rows.length < AVATAR_H) rows.push("");
	for (var i = 0; i < AVATAR_H; i++) rows[i] = beside(rows[i], avatar[i], width);
	return rows;
}

// Lay the whole conversation out as screen lines: [{kind, post, pad, text}] and each post's first/last line.
// Posts are shown in full (Down scrolls through a long one); a thin rule separates posts.
function layout(posts, width) {
	var lines = [];
	for (var i = 0; i < posts.length; i++) {
		var p = posts[i], pad = convoRepeat("  ", p.indent), bw = width - pad.length - 5;   // room for the focus box
		if (i) lines.push({ post: -1, kind: "sep", pad: convoRepeat("  ", posts[i - 1].indent) });
		p.first = lines.length;
		lines.push({ post: i, kind: "hdr", pad: pad });
		var body = p.art ? p.lines : bodyRows(p, bw);   // art: full width from column 1, never wrapped
		if (!body.length) body = [""];            // so every post is at least two lines: see readLine()
		for (var j = 0; j < body.length; j++) lines.push({ post: i, kind: p.art ? "art" : "body", pad: pad, text: body[j] });
		p.last = lines.length - 1;
	}
	if (posts.length) lines.push({ post: -1, kind: "sep", pad: convoRepeat("  ", posts[posts.length - 1].indent) });   // the last box's bottom edge
	return lines;
}

// The focused post sits in a box: its header is the top edge, the separator after it the bottom edge.
function boxEdge(pad, text, end) {
	var fill = W() - 1 - pad.length - convoVis(text).length;
	return "\x01n" + pad + text + C.focusBar + convoRepeat("\xC4", fill - 1) + end;
}
function boxRow(pad, text, attr) {
	var fill = W() - 3 - pad.length - convoVis(text).length - 1;
	return "\x01n" + pad + C.focusBar + "\xB3 " + attr + text + "\x01n" + convoRepeat(" ", Math.max(0, fill)) + C.focusBar + "\xB3";
}

// The highlight is on the post at the reading line, this many lines down: room for the last 2 lines of the post
// above + the separator. Near the start the line moves down with the scrolling, so that the first post has it at the top.
var CONTEXT = 3;
function readLine(top) { return top + Math.min(top, CONTEXT); }
// The scroll position that brings screen line n to the reading line.
function topFor(n) { return n < 2 * CONTEXT ? Math.ceil(n / 2) : n - CONTEXT; }
// PgUp / PgDn step while reading; Up / Down move one line.
var PAGE = 5;

// The post that owns screen line n (a separator belongs to the post below it).
function ownerOf(lines, n) {
	for (var i = n; i < lines.length; i++) if (lines[i].post >= 0) return lines[i].post;
	return lines.length ? lines[lines.length - 1].post : 0;
}

function threadScreen(g, a, thr, focusNum, nav) {
	try { return threadView(g, a, thr, focusNum, nav); } finally { syncReads(a.sub.code); }
}

// A post counts as read the moment it gets the highlight. Posts that were unread when the conversation was
// opened keep their "new" tag until you leave, so you can see what was new.
function threadView(g, a, thr, focusNum, nav) {
	var posts = convoFlatten(thr), code = a.sub.code, canPost = msg_area.sub[code].can_post;
	status("Loading the conversation ...");
	if (!loadBodies(a.sub.code, posts)) { status("Can't open " + a.sub.name + " - press a key"); getKey(); return; }
	var focus = 0, top = 0, go = 0, lines = layout(posts, W()), lastW = W();   // go = post to scroll to, -1 = none
	var crumbs = [g.grp.name, a.sub.name, clean(thr.root.subject)];
	var ptr = msg_area.sub[code].scan_ptr || 0, wasNew = {};
	for (var i = 0; i < posts.length; i++) if (!reads.isRead(code, posts[i].hdr.number, ptr)) wasNew[i] = true;
	for (var i = 0; i < posts.length; i++) if (wasNew[i]) { go = i; break; }   // open at the first unread post
	if (focusNum) for (var i = 0; i < posts.length; i++) if (posts[i].hdr.number == focusNum) { go = i; break; }
	while (!quit) {
		if (W() != lastW) {                       // wrapped anew: keep the place inside the post
			var into = Math.max(0, readLine(top) - posts[focus].first);
			lines = layout(posts, W()); lastW = W();
			top = topFor(posts[focus].first + Math.min(into, posts[focus].last - posts[focus].first - 1));
		}
		var view = H() - 2;
		// The keys only scroll; the highlight follows. The end scrolls on until the last post is at the reading line.
		var maxTop = Math.max(topFor(posts[posts.length - 1].first), lines.length - view);
		if (go >= 0) top = topFor(posts[go].first);
		go = -1;
		top = Math.max(0, Math.min(top, maxTop));
		focus = ownerOf(lines, Math.min(readLine(top), lines.length - 1));
		reads.mark(code, posts[focus].hdr.number, ptr);
		titleBar(crumbs);
		for (var r = 0; r < view; r++) {
			var L = lines[top + r];
			if (!L) { put(r + 2, "\x01n"); continue; }
			if (L.kind == "sep") {
				var above = lines[top + r - 1];
				if (above && above.post == focus && !posts[focus].art) put(r + 2, boxEdge(above.pad, C.focusBar + "\xC0", "\xD9"));
				else put(r + 2, C.sep + convoRepeat("\xC4", W() - 1));
				continue;
			}
			var on = L.post == focus;
			if (L.kind == "hdr") {
				var P = posts[L.post], head = postHeader(P) + (wasNew[L.post] ? C.newMark + "  new" : "");
				if (on && !P.art) put(r + 2, boxEdge(L.pad, C.focusBar + "\xDA\xC4 " + head + C.focusBar + " ", "\xBF"));
				else put(r + 2, "\x01n" + L.pad + (on ? C.focusBar + "\xDB " : C.dim + "\xFE ") + head);
			} else if (L.kind == "art") put(r + 2, "\x01n" + L.text, "\x01n", convoVis(L.text).length >= W());
			else if (on) put(r + 2, boxRow(L.pad, L.text, convoIsQuote(L.text) ? C.quote : C.body));
			else put(r + 2, "\x01n" + L.pad + "  " + (convoIsQuote(L.text) ? C.quote : C.dim) + L.text);
		}
		keyRow("thread", canPost);
		var k = getKey();
		switch (k) {
			case KEY_DOWN: top++; break;
			case KEY_UP: top--; break;
			case KEY_PAGEDN: case " ": top += PAGE; break;
			case KEY_PAGEUP: top -= PAGE; break;
			case KEY_HOME: top = 0; break;
			case KEY_END: top = maxTop; break;
			case "\r":
				var at = postScreen(crumbs, posts, focus, code, ptr);
				if (at != focus) go = at;
				break;
			case "\x1b": return;
			case "?": showHelp("thread", canPost); break;
			case KEY_RIGHT: if (nav && nav.newer) return { move: -1 }; break;   // the list is newest first
			case KEY_LEFT: if (nav && nav.older) return { move: 1 }; break;
			case "r": case "R":
				if (!canPost) break;
				var rn = postMessage(code, posts[focus].hdr);
				if (rn) return { posted: rn };
				break;                                           // cancelled: redraw as it was
			case "n": case "N":
				if (!canPost) break;
				var nn = postMessage(code, null);
				if (nn) return { posted: nn };
				break;
			case "q": case "Q":
				if (!SHELL) quit = true;
				return;
		}
	}
}

// ---------- Posting (Synchronet's own bbs.post_msg) ----------
// Network rule: the reader never writes messages itself. bbs.post_msg() asks for the subject,
// opens the caller's own editor (SlyEdit etc.), and on save stores the post; Synchronet and SBBSecho / QWK export
// then add the reply link, MSGID/REPLY, tear and origin lines exactly as for any other reader.
// replyHdr = the post being replied to (null = new conversation). Returns the new post's number, or 0 (cancelled).
function postMessage(code, replyHdr) {
	// The MsgBase stays OPEN through bbs.post_msg: Synchronet quotes the original through the header's own MsgBase
	// (quotemsg reads the text with it), so a closed one fails with "reading data\subs\<code>".
	var full = null, before = 0, mb = new MsgBase(code), opened = mb.open();
	if (opened) {
		before = mb.last_msg;
		if (replyHdr) full = mb.get_msg_header(false, replyHdr.number, true);   // full header for the reply links
	}
	if (replyHdr && !full) { if (opened) mb.close(); status("Can't read that post - press a key"); getKey(); return 0; }
	if (full) full.subject = strip_ctrl(full.subject);   // as DDMsgReader does before bbs.post_msg
	var ok = false;
	if (SHELL && !convoNetworked(code)) {   // the shell's own editor. Networked areas wait until its posts are proven there.
		if (opened) mb.close();
		ok = composePost(code, full);
	} else if (SHELL) {           // the shell runs the stock editor on a second node (convo_post.js), so chat and games keep going
		if (opened) mb.close();
		SHELL.edit(code, replyHdr ? replyHdr.number : 0);
		ok = true;
	} else {
		// give the screen back with the caller's own pause / control-key settings while the editor runs
		bbs.sys_status = (bbs.sys_status & ~SS_PAUSEOFF) | (oldStatus & SS_PAUSEOFF);
		console.ctrlkey_passthru = oldPassthru;
		console.print("\x01n");
		console.clear();
		try { ok = full ? bbs.post_msg(code, WM_NONE, full) : bbs.post_msg(code, WM_NONE); }
		finally {
			if (opened) mb.close();
			bbs.sys_status |= SS_PAUSEOFF;
			console.ctrlkey_passthru = "+KNOPTUZ";
			console.print("\x01n");
			console.clear();
		}
	}
	if (!ok) return 0;
	// the new post = the newest one by this caller above the old last number
	var num = 0;
	mb = new MsgBase(code);
	if (mb.open()) {
		for (var i = mb.total_msgs - 1; i >= 0; i--) {
			var h = mb.get_msg_header(true, i, false);
			if (!h || h.number <= before) break;
			if (h.from_ext == String(user.number) || String(h.from).toLowerCase() == String(user.alias).toLowerCase()) { num = h.number; break; }
		}
		mb.close();
	}
	if (num) reads.mark(code, num, msg_area.sub[code].scan_ptr);   // your own post isn't "new" to you
	return num;
}

// ---------- ANSI art, full screen ----------
// Shown exactly as posted with the BBS's own display (colours, cursor moves, CP437 / UTF-8), with the caller's
// normal page pauses for tall art. Returns the key pressed afterwards.
function showArt(p, i, count) {
	var h = p.hdr;
	console.print("\x01n");
	console.clear();
	if (!(oldStatus & SS_PAUSEOFF)) bbs.sys_status &= ~SS_PAUSEOFF;   // the caller's own pause setting
	console.line_counter = 0;
	var mode = P_NOATCODES | ((h.is_utf8 && typeof P_UTF8 != "undefined") ? P_UTF8 : 0);
	console.putmsg(p.raw, mode);
	bbs.sys_status |= SS_PAUSEOFF;
	console.print("\x01n\r\n" + C.keys + " " + clean(h.from) + "  " + strftime("%b %d %Y", h.t) + "  -  post " + (i + 1) + " of " + count +
		"   " + C.hot + "F1" + C.keys + " help  " + C.hot + "Lt/Rt" + C.keys + " prev/next  " + C.hot + "any key" + C.keys + " back \x01n");
	artOpen = true;
	if (SHELL) SHELL.quiet = true;              // art fills the screen, so the header stays off it
	try { return getKey(); } finally { artOpen = false; if (SHELL) SHELL.quiet = false; }
}

// ---------- One post, full screen ----------
function postScreen(crumbs, posts, i, code, ptr) {
	var top = 0;
	while (!quit) {
		var p = posts[i], h = p.hdr, w = W() - 2, view = H() - 2;
		reads.mark(code, h.number, ptr);
		if (p.art) {
			var ak = showArt(p, i, posts.length);
			if (ak == "?") { showHelp("post", false); continue; }
			if (ak == KEY_LEFT && i > 0) { i--; top = 0; continue; }
			if (ak == KEY_RIGHT && i < posts.length - 1) { i++; top = 0; continue; }
			if ((ak == "q" || ak == "Q") && !SHELL) quit = true;
			return i;
		}
		var head = [
			C.dim + "From " + C.from + clean(h.from) + (h.from_net_addr ? C.dim + "  (" + clean(h.from_net_addr) + ")" : ""),
			C.dim + "To   " + C.to + clean(h.to || "All"),
			C.dim + "Date " + C.date + strftime("%A %b %d %Y %H:%M", h.t) + C.dim + "   post " + (i + 1) + " of " + posts.length,
			C.dim + "Subj " + C.row + clean(h.subject)
		];
		if (p.avatar) {
			head = convoWrap(head, w - AVATAR_ROOM);          // a long subject goes on in the next row
			for (var a = 0; a < AVATAR_H; a++) head[a] = beside(head[a] || "", p.avatar[a], w);
		}
		head.push(C.dim + convoRepeat("\xC4", w));
		var body = convoWrap(convoJoin(p.full, w), w), all = head.length + body.length;
		if (top > Math.max(0, all - view)) top = Math.max(0, all - view);
		titleBar(crumbs);
		for (var r = 0; r < view; r++) {
			var n = top + r;
			if (n < head.length) put(r + 2, " " + head[n]);
			else if (n < all) { var t = body[n - head.length]; put(r + 2, " " + (convoIsQuote(t) ? C.quote : C.body) + t); }
			else put(r + 2, "\x01n");
		}
		keyRow("post");
		switch (getKey()) {
			case KEY_UP: top = Math.max(0, top - 1); break;
			case KEY_DOWN: top++; break;
			case KEY_PAGEUP: top = Math.max(0, top - PAGE); break;
			case KEY_PAGEDN: case " ": top += PAGE; break;
			case KEY_HOME: top = 0; break;
			case KEY_END: top = all; break;
			case KEY_LEFT: if (i > 0) { i--; top = 0; } break;
			case KEY_RIGHT: if (i < posts.length - 1) { i++; top = 0; } break;
			case "\x1b": return i;
			case "?": showHelp("post", false); break;
			case "q": case "Q":
				if (!SHELL) quit = true;
				return i;
		}
	}
	return i;
}

// ---------- main ----------
var oldStatus = SHELL ? SHELL.status : bbs.sys_status, oldPassthru = SHELL ? SHELL.passthru : console.ctrlkey_passthru;
var reads = new ConvoReads(user.number);
// A screen this reader can't draw on (small, or no ANSI) gets the BBS's own message reader instead.
var tooSmall = W() < 80 || console.screen_rows < 24, stockReader = !SHELL && (tooSmall || !console.term_supports(USER_ANSI));
try {
	bbs.sys_status |= SS_PAUSEOFF;
	console.ctrlkey_passthru = "+KNOPTUZ";   // PgUp/PgDn arrive as Ctrl-P / Ctrl-N, and the other Ctrl keys would open stock screens
	console.print("\x01n");
	console.clear();
	if (tooSmall && SHELL) {
		console.print(C.note + "Conversations needs an 80x24 or larger screen (yours is " + W() + "x" + console.screen_rows + ").\r\n\x01n");
		console.pause();
	} else if (!stockReader) {
		// "convo.js <area code>" opens at that area's conversations; Esc then goes up through its network to all of them
		var startSub = !SHELL && argc ? msg_area.sub[argv[0]] : null;
		if (startSub && startSub.can_read) {
			var startGroup = readableGroup(msg_area.grp_list[startSub.grp_index]);
			threadListScreen(startGroup, { sub: startSub });
			if (!quit) areaScreen(startGroup);
		}
		if (!quit) groupScreen();
	}
} finally {
	reads.save();
	bbs.sys_status = oldStatus;
	console.ctrlkey_passthru = oldPassthru;
	console.print("\x01n");
	console.clear();
}
if (stockReader) bbs.scan_msgs();
