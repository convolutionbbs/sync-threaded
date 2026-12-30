// Screen helpers shared by the Messages reader, the post editor and the shell's Mail and Files tabs.
// Needs TOP (rows the shell keeps), C (theme colours) and convoRepeat in the scope that loads it.
"use strict";

var BAR_TITLE = "Message Areas", BAR_CENTER = false;     // a program sets these after loading this file

function W() { return console.screen_columns; }
function H() { return console.screen_rows - TOP; }
function clean(s) { return strip_ctrl(String(s || "")).replace(/[\x00-\x1f\x7f]/g, ""); }
function fit(s, w) { s = clean(s); if (w <= 0) return ""; return s.length > w ? s.substr(0, w) : s + convoRepeat(" ", w - s.length); }
function rfit(s, w) { s = clean(s); return s.length >= w ? s.substr(0, w) : convoRepeat(" ", w - s.length) + s; }

// Write one screen row. Never touches the bottom-right cell (it would scroll the screen).
function put(y, text, fill, full) {
	console.gotoxy(1, y + TOP);
	if (y >= H() || full) { console.print(text + "\x01n"); return; }
	console.print(text + (fill || "\x01n") + "\x01>");
}
function titleBar(crumbs) {
	var s = " " + BAR_TITLE;
	for (var i = 0; i < crumbs.length; i++) s += " \xAF " + crumbs[i];
	if (BAR_CENTER) s = convoRepeat(" ", Math.floor((W() - clean(s).length - 1) / 2)) + s;     // s starts with a blank of its own
	// A full row colours the one below it too. Lists draw over that; a centred bar may have nothing under it, so it leaves the last cell to put().
	put(1, C.bar + fit(s, W() - (BAR_CENTER ? 1 : 0)), C.bar);
}
// Synchronet decodes the arrow keys but hands a function key back a piece at a time. What follows the Esc depends on the terminal:
// O P (xterm, PuTTY), [ 1 1 ~ (SyncTERM), [ [ A (Linux console).
var F_KEYS = { "OP": "F1", "[11~": "F1", "[[A": "F1", "OQ": "F2", "[12~": "F2", "[[B": "F2" };
function escapeKey() {
	var s = "", k;
	while (s === "" || /^(O|\[\[|\[[0-9;]*)$/.test(s)) {       // the start of a code, not yet all of it
		// Synchronet has waited for the rest itself, but takes these two for whole codes: their last key may still be on the line, so wait as long as it does after an Esc
		k = console.inkey(K_NOSPIN | K_NOCRLF, s == "O" || s == "[[" ? 1000 : 60);
		if (!k) break;
		s += k;
	}
	if (F_KEYS[s]) return F_KEYS[s];
	if (/^(O[RS]|\[\[[C-E]|\[[0-9;]*[@-Z\\-~])$/.test(s)) return "";     // another function key: nothing, not an Esc and loose letters
	// Back to the front, last one first: after an Esc of its own, the O of an F1 or F2 already waits there (behind it, the Q of F2 would quit).
	s.split("").reverse().forEach(function (key) { console.ungetkeys(key, true); });
	return "\x1b";
}
function status(msg) { put(H(), C.keys + fit(" " + msg, W() - 1)); }

// A lightbar list. opts: crumbs, items, row(item, width, selected) -> string, empty, header(width); sel and top keep its place.
function listView(opts) { return H() - 2 - (opts.header ? 1 : 0); }

function listDraw(opts) {
	if (opts.sel === undefined) { opts.sel = 0; opts.top = 0; }
	var head = opts.header ? 1 : 0, view = listView(opts), n = opts.items.length;
	if (opts.sel >= n) opts.sel = n - 1;
	if (opts.sel < 0) opts.sel = 0;
	if (opts.sel < opts.top) opts.top = opts.sel;
	if (opts.sel >= opts.top + view) opts.top = opts.sel - view + 1;
	titleBar(opts.crumbs);
	if (head) put(2, C.head + fit(opts.header(W()), W()));
	for (var r = 0; r < view; r++) {
		var i = opts.top + r, y = r + 2 + head;
		if (!n && r == 1) put(y, C.dim + "  " + opts.empty);
		else if (i < n) put(y, (i == opts.sel ? C.sel : C.row) + opts.row(opts.items[i], W(), i == opts.sel), i == opts.sel ? C.sel : "\x01n");
		else put(y, "\x01n");
	}
}

// Returns true when the key moved the highlight.
function listMove(opts, k) {
	var view = listView(opts);
	switch (k) {
		case KEY_UP: opts.sel--; break;
		case KEY_DOWN: opts.sel++; break;
		case KEY_PAGEUP: opts.sel -= view; break;
		case KEY_PAGEDN: opts.sel += view; break;
		case KEY_HOME: opts.sel = 0; break;
		case KEY_END: opts.sel = opts.items.length - 1; break;
		default: return false;
	}
	return true;
}

// Bottom key row from [key, word] pairs.
function keyLine(keys) {
	var s = "", plain = 0;
	for (var i = 0; i < keys.length; i++) {
		var part = keys[i][0].length + keys[i][1].length + 3;
		if (plain + part > W() - 1) break;     // one cell too many would wrap and scroll the whole screen
		s += C.hot + " " + keys[i][0] + C.keys + " " + keys[i][1] + " ";
		plain += part;
	}
	put(H(), s + C.keys + convoRepeat(" ", Math.max(0, W() - 1 - plain)));
}
