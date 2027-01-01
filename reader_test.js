// The Messages reader on its own, as the stock command shell runs it (no Convolution shell around it). Runs under Node with
// Synchronet stubbed: one network, one area, a post and its reply. Run with: node reader_test.js
"use strict";
var fs = require("fs"), path = require("path"), vm = require("vm"), test = require("node:test"), assert = require("assert");
var DIR = __dirname + "/";
var F1 = ["\x1b", "O", "P"], F2 = ["\x1b", "O", "Q"], ESC = ["\x1b", ""];     // "" = nothing more waiting

// bodies: the lines of each post, "art" = an ANSI post with nothing in it, "plain" = text under an [ANSI] subject, "box" = line drawing under one (default: two one-line posts). A function as key runs first. screens = the rows of the conversation screen before each key.
function convoRepeatX(s, n) { return Array(n + 1).join(s); }
// bodies as an 80-column editor wraps them: 78 wide, too wide for the 74 cells of a post
var W78 = "aaaaaaaaa bbbbbbbbb ccccccccc ddddddddd eeeeeeeee fffffffff ggggggggg hhh one of";
var BODY = {
	para: [W78.substr(2), "them is the next line.", "", "New paragraph."],
	quoted: ["> " + W78.substr(4), "> them is quoted.", ">> " + "deeper", "mine"],
	quotedlink: ["> " + convoRepeatX("word ", 70) + convoRepeatX("U", 61) + " end"],
	nested: [" AB> CD> " + W78.substr(10), " AB> CD> them is nested."],
	list: [W78.substr(2), "- item", W78.substr(2), "1. item", W78.substr(2), "   indented", W78.substr(2), "--- tear", W78.substr(2), "Log Message:"],
	own: [W78.substr(2), W78.substr(2, 40), "Own line."]
};
function run(keys, args, bodies, screen) {
	// peeked: how many keys at the front Synchronet has already taken in; after an Esc it takes in the next one, and ungetkeys without "insert" adds behind them
	var asked = [], waits = [], peeked = 0, out = "", queue = [].concat.apply([], keys), left = queue.length, sub = { code: "test", name: "Test Area", can_read: true, can_post: false, grp_index: 0, scan_ptr: 0, last_read: 0 };
	var posts = [{ number: 1, attr: 0, type: 0, from: "Ann", to: "All", subject: "Hello", when_written_time: 1790000000, when_imported_time: 1790000000 },
		{ number: 2, attr: 0, type: 0, from: "Bob", to: "Ann", subject: "Re: Hello", thread_back: 1, when_written_time: 1790000100, when_imported_time: 1790000100 }], stock = [], row = 0, rows = [], screens = [];
	if (bodies) posts = bodies.map(function (n, i) { return { number: i + 1, attr: 0, type: 0, from: "P" + (i + 1), to: "All", subject: n == "subject" ? convoRepeatX("S", 70) + "end" : /art|plain|box/.test(n) ? "[ANSI] pic" : "Long", thread_back: i ? 1 : 0, when_written_time: 1790000000 + i, when_imported_time: 1790000000 + i }; });
	function body(i) { if (!bodies) return "body of post " + i + "\r\n"; if (bodies[i - 1] == "art") return "\x1b[0m\r\n"; if (bodies[i - 1] == "box") return "\xDA\xC4\xBF\r\n"; if (bodies[i - 1] == "wide") return convoRepeatX("w", 75) + "\r\n" + convoRepeatX("v", 75) + "\r\n"; if (bodies[i - 1] == "quote") return "> " + convoRepeatX("q", 70) + "\r\n> end\r\n\r\nmy answer\r\nmore\r\n> " + convoRepeatX("q", 70) + "\r\n\r\nand here\r\n"; if (bodies[i - 1] == "link") return convoRepeatX("word ", 5) + convoRepeatX("L", 65) + " end\r\n"; if (bodies[i - 1] == "tail") return convoRepeatX("L", 70) + " " + convoRepeatX("M", 70) + " short end\r\n"; if (BODY[bodies[i - 1]]) return BODY[bodies[i - 1]].join("\r\n"); if (bodies[i - 1] == "flow") return convoRepeatX("word ", 90) + "\r\n"; if (bodies[i - 1] == "plain") return "just words\r\n"; var s = ""; for (var n = 1; n <= bodies[i - 1]; n++) s += "p" + i + " line " + n + "\r\n"; return s; }
	function next() { if (!queue.length) throw new Error("the reader wanted more keys than the test gave it"); screens.push(rows.slice()); if (typeof queue[0] == "function") queue.shift()(box); var k = queue.shift(); if (peeked) peeked--; if (k == "\x1b" && queue[0] && typeof queue[0] == "string") peeked = Math.max(peeked, 1); return k; }
	function MsgBase() { this.total_msgs = posts.length; this.last_msg = posts.length; }
	MsgBase.prototype = { open: function () { return true; }, close: function () {}, get_msg_header: function (byOffset, i) { return Object.assign({}, posts[byOffset ? i : i - 1]); },
		get_msg_index: function (byOffset, i) { return posts[i]; }, get_msg_body: function (byOffset, i) { return body(i); } };
	function File() { this.exists = false; }
	File.prototype = { open: function () { return true; }, write: function () {}, close: function () {}, remove: function () {} };
	var box = vm.createContext({
		console: { screen_columns: 80, screen_rows: 24, ctrlkey_passthru: "own", term_supports: function () { return !(screen && screen.plain); }, getkey: next, inkey: function (mode, ms) { waits.push(ms); return next(); }, ungetkeys: function (s, insert) { s.split("").forEach(function (c) { if (insert === true) queue.unshift(c); else queue.splice(peeked, 0, c); peeked++; }); },
			print: function (s) { out += s; rows[row] = (rows[row] || "") + s.replace(/\x01./g, ""); }, clear: function () { out += "\f"; }, gotoxy: function (x, y) { if (typeof x == "object") y = x.y; row = y; rows[y] = ""; }, pause: function () {} },
		base64_decode: function (d) { return d == "broken" ? null : d; }, LOG_WARNING: 4, MSG_ANONYMOUS: 1, bbs: { mods: {}, online: true, sys_status: 5, scan_msgs: function () { stock.push(box.bbs.sys_status + box.console.ctrlkey_passthru); } }, USER_ANSI: 2, argc: (args || []).length, argv: args || [], js: { exec_dir: DIR, terminated: false }, system: { data_dir: "/nowhere/" }, user: { number: 74, alias: "Tester" },
		msg_area: { grp_list: [{ name: "TestNet", description: "TestNet", sub_list: [sub] }], sub: { test: sub } },
		MsgBase: MsgBase, File: File, mkpath: function () {}, log: function () {}, strip_ctrl: function (s) { return s.replace(/\x01./g, ""); },
		strftime: function () { return "Dec 29 2026"; }, format: function (f, n) { return f.replace(/%0?\d*u|%s/, n); },
		require: function () {}, K_NOSPIN: 1, K_NOCRLF: 2, SS_PAUSEOFF: 64, MSG_DELETE: 128, MSG_MODERATED: 1024, MSG_VALIDATED: 2048, MSG_TYPE_BALLOT: 4, MSG_TYPE_POLL_CLOSURE: 5,
		KEY_UP: "\x1e", KEY_DOWN: "\n", KEY_LEFT: "\x1d", KEY_RIGHT: "\x06", KEY_HOME: "\x02", KEY_END: "\x05", KEY_PAGEUP: "\x10", KEY_PAGEDN: "\x0e"
	});
	box.load = function (scope, file) {
		if (scope == "graphic.js") { box.Graphic = function (w, h) { this.MSG = ""; for (var y = 0; y < h; y++) this.MSG += "\x01h\x01b" + (screen.avatars == "odd" ? "\x0e\x0b\xff\x01A@@@@@" : "@@@@@@@@@") + y + "\x01N\r\n"; }; return; }
		if (file == "avatar_lib.js") return { options: {}, size: 120, read: function () { if (screen && screen.avatars == "throws") throw new Error("bad file"); return screen && screen.avatars ? { data: screen.avatars == "broken" ? "broken" : screen.avatars == "short" ? "x" : convoRepeatX("x", 120) } : null; }, is_enabled: function (a) { return !!a; } };
		if (file == "modopts.js") { asked.push([].slice.call(arguments, 2).join("/")); return screen && screen.max_posts; }
		if (typeof scope == "object") return { get: function (a, b, d) { return d; }, set: function () {} };      // userprops.js
		vm.runInContext(fs.readFileSync(scope, "latin1").replace(/^"use strict";/m, ""), box, scope);
	};
	if (screen && screen.w) { box.console.screen_columns = screen.w; box.console.screen_rows = screen.h; }
	vm.runInContext(fs.readFileSync(DIR + "convo.js", "latin1").replace(/^"use strict";/m, ""), box, "convo.js");
	return { out: out.replace(/\x01./g, ""), unused: queue.length, given: left, sub: sub, box: box, screens: screens, stock: stock, waits: waits, asked: asked };
}

test("F1 opens the help on every screen and does not go back", function () {
	var r = run([F1, "x", "\r", F1, "x", "\r", F1, "x", "\r", F1, "x", "q"]);
	assert.strictEqual(r.unused, 0);
	assert.strictEqual(r.out.split("Conversations v0.9 help").length - 1, 4);
	assert.ok(r.out.indexOf("body of post 1") > 0 && r.out.indexOf("body of post 2") > 0);
});
test("F1 and F2 as every terminal sends them; other function keys do nothing", function () {
	[["OP", "OQ"], ["[11~", "[12~"], ["[[A", "[[B"]].forEach(function (codes) {
		var key = function (c) { return ["\x1b"].concat(c.split("")); };
		var r = run([key(codes[0]), "x", key(codes[1]), ESC, "\r", "\r", key(codes[1]), ESC, "q"]);
		assert.strictEqual(r.unused, 0, codes[0]);
		assert.strictEqual(r.out.split("Conversations v0.9 help").length - 1, 1, codes[0]);
		assert.strictEqual(r.out.split("Colour theme").length - 1, 2, codes[1]);
	});
	["[13~", "[24~", "[1;2P", "OR", "[[C"].forEach(function (c) {
		var r = run(["\r", "\r", ["\x1b"].concat(c.split("")), "\r", "q"]);
		assert.ok(r.out.indexOf("body of post 1") > 0 && r.unused === 0, c + " does not go back a level");
	});
	assert.deepStrictEqual(run([F2, ESC, "q"]).waits, [60, 1000, 60], "the last key of a code may come late; Esc alone stays quick");
	assert.strictEqual(run(["\r", ["\x1b", "[", ""], "[", "q"]).unused, 0, "Esc and a [ typed by hand still work");
});
test("F1 or F2 right after Esc: back one level, then the help or the themes, and no Q that quits", function () {
	var r = run(["\r", "\r", "\r", "\x1b", F1, "x", "\r", "\x1b", F2, ESC, "q"]);
	assert.strictEqual(r.unused, 0);
	assert.strictEqual(r.out.split("Conversations v0.9 help").length - 1, 1);
	assert.strictEqual(r.out.split("Colour theme").length - 1, 1);
});
test("F2 opens the theme picker; Esc closes it and the list is still there", function () {
	var r = run([F2, ESC, "q"]);
	assert.strictEqual(r.unused, 0);
	assert.ok(/theme/i.test(r.out));
});
test("Esc goes back one level at a time and leaves from the top", function () {
	assert.strictEqual(run(["\r", "\r", "\r", ESC, ESC, ESC, ESC]).unused, 0);
});
test("reading moves the caller's marker; their own settings come back", function () {
	var r = run(["\r", "\r", "\r", "\n", "\n", ESC, "q"]);
	assert.strictEqual(r.sub.scan_ptr, 2);
	assert.strictEqual(r.box.bbs.sys_status, 5);
	assert.strictEqual(r.box.console.ctrlkey_passthru, "own");
});
test("an area code opens that area; Esc climbs through its network to all networks", function () {
	var r = run(["\r", ESC, ESC, ESC, ESC], ["test"]);
	assert.strictEqual(r.unused, 0);
	assert.ok(r.out.indexOf("body of post 1") > 0);
	assert.ok(r.out.indexOf("Loading Test Area") < r.out.indexOf("Loading TestNet areas"));
	assert.ok(r.out.indexOf("Loading TestNet areas") < r.out.indexOf("Loading message areas"));
});
test("Q in the area it opened at leaves at once; an unknown area shows all networks", function () {
	var r = run(["q"], ["test"]);
	assert.strictEqual(r.unused, 0);
	assert.ok(r.out.indexOf("Loading message areas") < 0);
	assert.ok(run(["q"], ["nosuch"]).out.indexOf("Loading message areas") > 0);
});

// Avatars: 6 rows at the right of a post, never over its text
var DOWN = "\n", AV = { avatars: true };
test("a short post gets its avatar at the right, in six rows; the next post follows below", function () {
	var t = views([], [2, 1], AV)[0].text;
	assert.ok(/^p1 line 1 +@{9}0$/.test(t[1]), t[1]);
	assert.ok(/^@{9}5$/.test(t[6]), t[6]);
	assert.ok(/^p2 line 1 +@{9}0$/.test(t[9]), t[9]);
});
test("under a wide quote the avatar goes beside the first text with room for it", function () {
	var t = views([], ["quote", 1], AV)[0].text;
	assert.strictEqual(t[1], "> " + convoRepeatX("q", 70));
	assert.ok(/^my answer$/.test(t[4]) && /^and here +@{9}0$/.test(t[8]) && /^@{9}5$/.test(t[13]), t.join("|"));
	assert.ok(/^p2 line 1 +@{9}0$/.test(t[16]), t[16]);
});
test("a long line with links gets the avatar beside its short last row", function () {
	var t = views([], ["tail"], AV)[0].text;
	assert.ok(t[1] == convoRepeatX("L", 70) && t[2] == convoRepeatX("M", 70) && /^short end +@{9}0$/.test(t[3]), t.join("|"));
});
test("a post with wide lines keeps them whole, with the avatar below; full-screen it is at the top", function () {
	var v = views(["\r"], ["wide"], AV);
	assert.strictEqual(v[0].text[1], convoRepeatX("w", 75));
	assert.strictEqual(v[0].text[2], convoRepeatX("v", 75));
	assert.ok(/^@{9}0$/.test(v[0].text[3]) && /^@{9}5$/.test(v[0].text[8]), v[0].text.join("|"));
	for (var y = 0; y < 6; y++) assert.ok(new RegExp("@{9}" + y + "$").test(v[1].text[y]), v[1].text[y]);
	assert.strictEqual(v[1].text[7], convoRepeatX("w", 75));
	assert.ok(views([], ["link"], AV)[0].text.indexOf(convoRepeatX("L", 65) + " end") > 0, "a link stays whole");
});
test("a long line that flows is wrapped beside the avatar, then full width below it", function () {
	var t = views([], ["flow"], AV)[0].text, words = t.join(" ").match(/word/g);
	assert.strictEqual(words.length, 90);
	assert.ok(/^word .*word +@{9}0$/.test(t[1]));
	assert.strictEqual(t[7].length, 74);                    // 15 words: full width again
});
test("broken avatar data means no picture, never a stop; control characters become blanks", function () {
	["broken", "short", "throws"].forEach(function (kind) {
		assert.ok(views([], [2], { avatars: kind })[0].text.join("").indexOf("@") < 0);
	});
	var raw = run(["\r", "\r", "\r", "q"], [], [2], { avatars: "odd" }).screens[3].join("");
	assert.ok(/ {4}@{5}0/.test(raw) && !/[\x00-\x1f\x7f\xff]/.test(raw));
});
test("a long subject is whole beside the avatar in the full-screen view", function () {
	assert.ok(views(["\r"], ["subject"], AV)[1].text.join("").replace(/[ @0-9]/g, "").indexOf(convoRepeatX("S", 70) + "end") >= 0);
});
test("every row stays inside 79 cells with avatars", function () {
	run(["\r", "\r", "\r", DOWN, "\r", ESC, "q"], [], [2, "flow", "wide", 9, "subject"], AV).screens.slice(3).forEach(function (rows) {
		rows.forEach(function (x, y) { if (y > 1 && y < 24) assert.ok(x.length <= 80, y + ": " + x.length); });
	});
});

// Lines too wide for the box: an even paragraph, not a leftover word under every line
function shown(name) { return views([], [name])[0].text.map(function (x) { return x.replace(/ +$/, ""); }).slice(1).filter(String); }
test("a paragraph an editor wrapped too wide is wrapped again as one", function () {
	assert.deepStrictEqual(shown("para").slice(0, 3), [W78.substr(2, 71), "one of them is the next line.", "New paragraph."]);
	assert.deepStrictEqual(shown("quoted").slice(0, 4), ["> " + W78.substr(4, 69), "> one of them is quoted.", ">> deeper", "mine"]);
	assert.ok(shown("nested")[1].indexOf("AB> CD> ") == 0 && /of them is nested\.$/.test(shown("nested")[1]), shown("nested").join("|"));
});
test("a long link in a quote is never cut in two", function () {
	assert.ok(new RegExp("> .*U{61} end").test(shown("quotedlink").join("|")), shown("quotedlink").join("|"));
});
test("lists, indents, tear lines and the author's own line breaks stay", function () {
	var t = shown("list");
	["- item", "1. item", "indented", "--- tear", "Log Message:"].forEach(function (x) { assert.ok(t.indexOf(x) > 0, x + " in " + t.join("|")); });
	assert.ok(shown("own").indexOf("Own line.") > 0, shown("own").join("|"));
});

// Lists
test("list columns line up under their headings", function () {
	run(["\r", "\r", "q"], [], [1, 1]).screens.slice(0, 3).forEach(function (rows) {
		var i = 0; while (!/ (latest|date) /.test(rows[i] || "")) i++;
		assert.strictEqual(rows[i].search(/latest|date/), rows[i + 1].search(/[A-Z][a-z]{2} \d|\d\d\/\d\d/), rows[i] + "|" + rows[i + 1]);
	});
});

test("a list name is in the row colour while something in it is new, dim once all is read, plain on the selected row", function () {
	var box = run(["q"]).box, C = box.C;
	assert.notStrictEqual(C.row, C.dim);
	assert.ok(box.listCells(79, false, 1, "Name", []).indexOf(C.row + "Name") > 0);
	assert.ok(box.listCells(79, false, 0, "Name", []).indexOf(C.dim + "Name") > 0);
	assert.ok(box.listCells(79, true, 1, "Name", []).indexOf("\x01") < 0);
});

test("pipe colour codes become colours and leave the text", function () {
	var box = run(["q"]).box, one = function (s) { return box.convoCleanBody(s, false).join("\n"); };
	assert.strictEqual(box.convoVis(one("|08/|07- |03J0hnny |08| |11BrokenBit|08.|11us|08:|112323 |07-|08/|07")), "/- J0hnny | BrokenBit.us:2323 -/");
	assert.strictEqual(one("|04red |12bright"), "\x01n\x01rred \x01n\x01h\x01rbright");
	assert.strictEqual(one("|17|14a|07b"), "\x014\x01n\x014\x01h\x01ya\x01n\x014\x01wb", "the background stays");
	assert.strictEqual(one("\x01n\x012x|01y\x01n|01z"), "\x01n\x012x\x01n\x012\x01by\x01n\x01n\x01bz", "also a Ctrl-A one, until a reset");
	assert.strictEqual(one("a | b |5 |24 |99 || c"), "a | b |5 |24 |99 || c");
	assert.strictEqual(one("|15they   |07\nnext"), "\x01n\x01h\x01wthey\x01n\x01w\n\x01wnext", "no blanks left before the last code");
	assert.strictEqual(one("a\x01\nb\x01"), "a\nb", "no half code at a line end");
	assert.strictEqual(one("|17bar  |16"), "\x014bar  \x010", "a coloured bar keeps its blanks");
	assert.strictEqual(box.convoAnsiRender("\x1b[44mA|12B|16C|99", false).join(), "\x01n\x01w\x014A\x01n\x01h\x01r\x014B\x01n\x01h\x01rC|99", "in ANSI art too");
});

// Scrolling: every key press moves the text by its lines and nothing else; the highlighted post (its header has the box corner) follows.
var UP = "\x1e", PGDN = "\x0e", END = "\x05", HOME = "\x02";
function views(keys, bodies, screen) {
	return run(["\r", "\r", "\r"].concat(keys, ["q"]), [], bodies, screen).screens.slice(3).map(function (rows) {
		var text = []; for (var y = 2; y < 24; y++) text.push((rows[y] || "").replace(/[^ -~]/g, " ").trim());
		var on = -1; for (var y = 2; y < 24; y++) { var m = /\xDA\xC4 (P\d+)/.exec(rows[y] || ""); if (m) on = +m[1].slice(1); }
		return { text: text, on: on };
	});
}
function press(key, n) { return Array.apply(null, Array(n)).map(function () { return key; }); }
[[1, 1], [1, 1, 1, 1, 1], [0, 0, 0, 0], [30, 1, 1], [1, 40], [3, 25, 2, 1, 12, 1], [1, 2, 1, 1]].forEach(function (bodies) {
	test("Down always scrolls one line and reaches every post: " + bodies, function () {
		[undefined, AV].forEach(function (screen) {
		var total = bodies.reduce(function (n, b) { return n + Math.max(b, screen ? 6 : 1) + 2; }, 0), v = views(press(DOWN, total), bodies, screen), seen = {}, stopped = false, last = 1;
		for (var i = 1; i < v.length; i++) {
			var same = v[i].text.join("|") == v[i - 1].text.join("|") && v[i].on == v[i - 1].on;
			if (same) { stopped = true; continue; }
			assert.ok(!stopped, "it moved again after the end");
			assert.deepStrictEqual(v[i].text.slice(0, 21).filter(String), v[i - 1].text.slice(1).filter(String), "not one line at key " + i);
			if (v[i].on < 0) continue;                 // a long post: its header is above the screen
			assert.ok(v[i].on == last || v[i].on == last + 1, "the highlight skipped a post");
			last = v[i].on;
		}
		v.forEach(function (x) { seen[x.on] = true; });
		for (var p = 1; p <= bodies.length; p++) assert.ok(seen[p], "post " + p + " never got the highlight");
		assert.ok(stopped);
		});
	});
});
test("Up retraces Down; End shows the last line and Home the first", function () {
	var b = [3, 25, 2, 1, 12, 1], v = views(press(DOWN, 9).concat(press(UP, 9)), b);
	for (var i = 0; i <= 9; i++) assert.deepStrictEqual(v[i], v[18 - i]);
	v = views([END, HOME, PGDN], b);
	assert.ok(v[1].text.indexOf("p6 line 1") >= 0 && v[1].on == 6);
	assert.deepStrictEqual(v[2], v[0]);
	assert.strictEqual(v[3].text[0], v[0].text[5]);
});
test("an art post with nothing in it, last or in the middle, does not stop the reader", function () {
	[[1, "art"], [1, 2, "art", 1], ["art"]].forEach(function (b) {
		var r = run(["\r", "\r", "\r"].concat(press(DOWN, 12), [END, HOME, END, "q"]), [], b);
		assert.strictEqual(r.unused, 0);
		assert.strictEqual(r.sub.scan_ptr, b.length);
	});
});
function size(w, h) { return function (box) { box.console.screen_columns = w; box.console.screen_rows = h; }; }
test("a resize keeps the place inside a long post", function () {
	var b = [80, 1], at = press(DOWN, 50), v = views(at.concat([size(80, 30), DOWN, size(100, 30), DOWN]), b), n = v.length;
	assert.strictEqual(v[n - 3].text[0], "p1 line 50");
	assert.strictEqual(v[n - 2].text[0], "p1 line 51");
	assert.strictEqual(v[n - 1].text[0], "p1 line 52");
});
test("back from full screen: on the post you moved to, also after a resize there", function () {
	[[], [size(100, 30)]].forEach(function (resize) {
		var v = views(["\r", "\x06", "\x06"].concat(resize, [ESC]), [2, 2, 2, 2]);
		assert.strictEqual(v[v.length - 1].on, 3);
	});
});
test("a small screen or one without ANSI gets the BBS's own reader, once, with the caller's settings back", function () {
	[{ w: 40, h: 25 }, { w: 80, h: 20 }, { plain: true }].forEach(function (screen) {
		assert.deepStrictEqual(run([], ["test"], null, screen).stock, ["5own"]);
	});
	assert.deepStrictEqual(run(["q"], ["test"]).stock, []);
});
test("a plain reply to an art post is shown as text, in its box", function () {
	var v = views([END], ["art", "plain"]);
	assert.strictEqual(v[1].on, 2);
	assert.ok(v[1].text.indexOf("just words") > 0);
});
test("line drawing under an [ANSI] subject stays art", function () {
	assert.strictEqual(views([END], [1, "box"])[1].on, -1);      // art has no box corner in its header
});
test("max_posts in modopts.ini sets how many posts are loaded; anything but a whole number above 0 means the default", function () {
	function first(max) { var r = run(["\r", "q"], ["test"], [1, 1, 1], { max_posts: max }); assert.deepStrictEqual(r.asked, ["threaded-shell/max_posts/"]); return [r.out.indexOf("p1 line 1") > 0, r.out.indexOf("p3 line 1") > 0, r.box.MAX_POSTS]; }
	assert.deepStrictEqual(first("2"), [false, true, 2]);
	assert.deepStrictEqual(first(2), [false, true, 2]);              // as a modopts/threaded-shell.ini file gives it
	[undefined, null, "", "0", 0, "-5", "10,000", "all", true].forEach(function (v) { assert.deepStrictEqual(first(v), [true, true, 5000], String(v)); });
});
test("the new-message marker never jumps over unread posts older than the 20,000 it looks at", function () {
	var box = run(["q"], ["test"]).box;
	function advance(total, read) {
		box.MsgBase = function () { this.total_msgs = total; }; box.MsgBase.prototype = { open: function () { return true; }, close: function () {}, get_msg_index: function (byOffset, i) { return { number: i + 1, attr: 0 }; } };
		var r = Object.create(box.ConvoReads.prototype); r.sets = { test: {} }; r.sets.test[read] = true;
		return r.advance("test", 0);
	}
	assert.strictEqual(advance(30000, 10001), 0);       // 10001 is the oldest of the newest 20,000
	assert.strictEqual(advance(20000, 1), 1);
});
function threads(posts) {      // posts: [from, to, subject]; returns each conversation's post numbers
	var box = run(["q"], ["test"]).box;
	return Array.from(box.convoBuildThreads(posts.map(function (p, i) { return { number: i + 1, from: p[0], to: p[1], subject: p[2], t: 1790000000 + i * 60 }; }), 0))
		.map(function (t) { return Array.from(t.posts, function (p) { return p.number; }).join(); }).sort();
}
test("subject matching: Re: joins, a repeated ad does not, a post to someone who wrote there does", function () {
	assert.deepStrictEqual(threads([["Ann", "All", "Hello"], ["Ann", "All", "Hello"], ["Bob", "Ann", "Re: Hello"], ["Cid", "BOB", "Hello"]]), ["1", "2,3,4"]);
});
test("a subject or name that is a built-in property is an ordinary one", function () {
	["constructor", "__proto__", "toString"].forEach(function (s) {
		assert.deepStrictEqual(threads([[s, "All", s], ["Bob", s, "Re: " + s], ["Ann", "All", "Other"]]), ["1,2", "3"]);
	});
});
test("thousands of posts are looked up, not compared with each other: one robot subject, or many subjects and posters in one conversation", function () {
	[function () { return ["Robot", "New files"]; }, function (i) { return ["P" + i % 50, "Re: New files in area number " + i]; }].forEach(function (make, n) {
		var reads = 0, box = run(["q"], ["test"]).box, posts = [], N = 3000, t0 = Date.now();
		for (var i = 1; i <= N; i++) (function (p) { posts.push(Object.defineProperty({ number: i, to: "All", subject: p[1], t: 1790000000 + i }, "from", { get: function () { reads++; return p[0]; } })); })(make(i));
		assert.strictEqual(box.convoBuildThreads(posts, 0).length, n ? 1 : N);
		assert.ok(reads < N * 10, reads + " reads");          // a few per post; comparing all takes millions
		assert.ok(Date.now() - t0 < 2000, "too slow");        // about 0.05 s; posts x subjects x posters took over 5 s
	});
});
