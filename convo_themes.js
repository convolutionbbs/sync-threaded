// Colour themes for every Convolution screen: the shell, the reader, Mail, Files and pop-ups. A screen never names a
// colour, only a role here, so a new theme or a new role changes everything at once. A door's own screen isn't ours to colour.
// Each theme gives every screen role a Synchronet Ctrl-A colour (16-colour floor: 8 foreground colours + bright,
// 8 backgrounds). The caller's choice is saved per user with Synchronet's userprops (data/user/NNNN.ini,
// [convolution] theme = <key>) so every Convolution screen can pick up the same setting.
"use strict";

var CONVOLUTION_THEMES = [
	{ key: "classic", name: "Classic Blue", c: {
		bar: "\x01n\x01h\x01w\x014", row: "\x01n\x01c", dim: "\x01n\x01b\x01h", sel: "\x01n\x01k\x016",
		newMark: "\x01n\x01h\x01y", keys: "\x01n\x01k\x017", hot: "\x01n\x01r\x017", from: "\x01n\x01h\x01w",
		to: "\x01n\x01c", date: "\x01n\x01b\x01h", body: "\x01n\x01w", quote: "\x01n\x01g", focusBar: "\x01n\x01h\x01y",
		sep: "\x01n\x01h\x01k", help: "\x01n\x01h\x01w\x014", head: "\x01n\x01h\x01k",
		note: "\x01n\x01h\x01y", alert: "\x01n\x01h\x01r", popBox: "\x01n\x01h\x01w\x014", popTitle: "\x01n\x01h\x01y\x014", popText: "\x01n\x01h\x01w\x014", popShadow: "\x01n\x010" } },
	{ key: "midnight", name: "Midnight Neon", c: {
		bar: "\x01n\x01h\x01w\x015", row: "\x01n\x01h\x01c", dim: "\x01n\x01b\x01h", sel: "\x01n\x01h\x01w\x015",
		newMark: "\x01n\x01h\x01y", keys: "\x01n\x01w\x014", hot: "\x01n\x01h\x01m\x014", from: "\x01n\x01h\x01m",
		to: "\x01n\x01h\x01c", date: "\x01n\x01b\x01h", body: "\x01n\x01w", quote: "\x01n\x01g", focusBar: "\x01n\x01h\x01m",
		sep: "\x01n\x01m", help: "\x01n\x01h\x01w\x015", head: "\x01n\x01m",
		note: "\x01n\x01h\x01y", alert: "\x01n\x01h\x01r", popBox: "\x01n\x01h\x01w\x015", popTitle: "\x01n\x01h\x01y\x015", popText: "\x01n\x01h\x01w\x015", popShadow: "\x01n\x010" } },
	{ key: "amber", name: "Amber CRT", c: {
		bar: "\x01n\x01k\x013", row: "\x01n\x01y", dim: "\x01n\x01h\x01k", sel: "\x01n\x01k\x013",
		newMark: "\x01n\x01h\x01y", keys: "\x01n\x01k\x013", hot: "\x01n\x01h\x01w\x013", from: "\x01n\x01h\x01y",
		to: "\x01n\x01y", date: "\x01n\x01y", body: "\x01n\x01h\x01y", quote: "\x01n\x01y", focusBar: "\x01n\x01h\x01w",
		sep: "\x01n\x01h\x01k", help: "\x01n\x01k\x013", head: "\x01n\x01h\x01k",
		note: "\x01n\x01h\x01y", alert: "\x01n\x01h\x01w", popBox: "\x01n\x01k\x013", popTitle: "\x01n\x01h\x01w\x013", popText: "\x01n\x01k\x013", popShadow: "\x01n\x010" } },
	{ key: "green", name: "Green Phosphor", c: {
		bar: "\x01n\x01k\x012", row: "\x01n\x01g", dim: "\x01n\x01h\x01k", sel: "\x01n\x01k\x012",
		newMark: "\x01n\x01h\x01g", keys: "\x01n\x01k\x012", hot: "\x01n\x01h\x01w\x012", from: "\x01n\x01h\x01g",
		to: "\x01n\x01g", date: "\x01n\x01g", body: "\x01n\x01h\x01g", quote: "\x01n\x01g", focusBar: "\x01n\x01h\x01w",
		sep: "\x01n\x01h\x01k", help: "\x01n\x01k\x012", head: "\x01n\x01h\x01k",
		note: "\x01n\x01h\x01g", alert: "\x01n\x01h\x01w", popBox: "\x01n\x01k\x012", popTitle: "\x01n\x01h\x01w\x012", popText: "\x01n\x01k\x012", popShadow: "\x01n\x010" } },
	{ key: "grey", name: "Shades of Grey", c: {
		bar: "\x01n\x01k\x017", row: "\x01n\x01w", dim: "\x01n\x01h\x01k", sel: "\x01n\x01h\x01w\x014",
		newMark: "\x01n\x01h\x01w", keys: "\x01n\x01k\x017", hot: "\x01n\x01b\x017", from: "\x01n\x01h\x01w",
		to: "\x01n\x01w", date: "\x01n\x01h\x01k", body: "\x01n\x01w", quote: "\x01n\x01c", focusBar: "\x01n\x01h\x01w",
		sep: "\x01n\x01h\x01k", help: "\x01n\x01k\x017", head: "\x01n\x01h\x01k",
		note: "\x01n\x01h\x01w", alert: "\x01n\x01h\x01w", popBox: "\x01n\x01k\x017", popTitle: "\x01n\x01b\x017", popText: "\x01n\x01k\x017", popShadow: "\x01n\x010" } }
];

var convolutionUserProps = load({}, "userprops.js");

function convolutionTheme(key) {
	for (var i = 0; i < CONVOLUTION_THEMES.length; i++) if (CONVOLUTION_THEMES[i].key == key) return CONVOLUTION_THEMES[i];
	return CONVOLUTION_THEMES[0];
}
// The caller's saved theme (guests and unknown keys get the first theme).
function convolutionUserTheme() {
	return convolutionTheme(String(convolutionUserProps.get("convolution", "theme", CONVOLUTION_THEMES[0].key)));
}
function convolutionSaveTheme(key) { return convolutionUserProps.set("convolution", "theme", key); }

// A themed window over whatever is on screen; whoever opens it redraws when it closes. A line is a plain string, a
// [key, text] pair (lined up in two columns), or { show, len } for text with its own colours. foot: [key, word] pairs set
// into the bottom edge, coloured like the key bar.
function convolutionPopup(c, title, lines, foot) {
	var cols = console.screen_columns, rows = console.screen_rows, keyW = 0, w = title.length + 6, footW = 0, i, s;
	lines = lines.slice(0, rows - 8);
	function isPair(l) { return l instanceof Array; }
	for (i = 0; i < lines.length; i++) if (isPair(lines[i])) keyW = Math.max(keyW, lines[i][0].length);
	function size(l) { return isPair(l) ? keyW + 2 + l[1].length : l.len !== undefined ? l.len : l.length; }
	for (i = 0; i < lines.length; i++) w = Math.max(w, size(lines[i]) + 4);
	for (i = 0; i < foot.length; i++) footW += foot[i][0].length + foot[i][1].length + 3;
	w = Math.min(cols - 6, Math.max(w, footW + 6));
	var inner = w - 2, x = Math.floor((cols - w) / 2) + 1, y = Math.max(3, Math.floor((rows - lines.length - 4) / 2) + 1), line = "\xC4";

	function pad(n) { var out = ""; while (out.length < n) out += " "; return out; }
	function edge(n) { var out = ""; while (out.length < n) out += line; return out; }
	function clip(t, n) { t = t.substr(0, n); return t + pad(n - t.length); }
	function shadow() { console.print(c.popShadow + "  \x01n"); }
	function row(l) {
		var n = inner - 2;
		console.gotoxy(x, y++);
		console.print(c.popBox + "\xB3 " + (isPair(l) ? c.popTitle + clip(l[0], keyW + 2) + c.popText + clip(l[1], n - keyW - 2) :
			l.len !== undefined ? l.show + c.popText + pad(n - l.len) : c.popText + clip(l, n)) + c.popBox + " \xB3");
		shadow();
	}

	s = " " + title.substr(0, w - 6) + " ";
	console.gotoxy(x, y++);
	console.print(c.popBox + "\xDA" + line + c.popTitle + s + c.popBox + edge(inner - 1 - s.length) + "\xBF");
	shadow();
	row("");
	for (i = 0; i < lines.length; i++) row(lines[i]);
	row("");
	s = "";
	for (i = 0; i < foot.length; i++) s += c.hot + " " + foot[i][0] + c.keys + " " + foot[i][1] + " ";
	console.gotoxy(x, y++);
	console.print(c.popBox + "\xC0" + line + s + c.popBox + edge(inner - 1 - footW) + "\xD9");
	shadow();
	console.gotoxy(x + 2, y);
	console.print(c.popShadow + pad(w) + "\x01n");
}

// Choose a colour theme, from anywhere. show(theme) puts it on screen as the highlight moves; nextKey() returns "UP",
// "DOWN", "ENTER", "ESC" or "" for a key that means nothing here. Enter saves it for this caller, Esc puts the old one back.
function convolutionThemePicker(current, show, nextKey) {
	var themes = CONVOLUTION_THEMES, i = 0, old, j, k, t, lines, name;
	for (j = 0; j < themes.length; j++) if (themes[j].key == current) i = j;
	old = themes[i];
	while (bbs.online && !js.terminated) {
		show(themes[i]);
		lines = [];
		for (j = 0; j < themes.length; j++) {
			t = themes[j].c;
			name = (themes[j].name + "                ").substr(0, 16);
			lines.push({ len: 53, show: themes[i].c.popText + (j == i ? " \xAF " : "   ") + name + " " + t.bar + " Title " + t.sel + " Pick " + "\x01n " +
				t.row + "Text " + t.from + "Name " + t.quote + "> quote " + t.newMark + "\xFE" + "\x01n" });
		}
		convolutionPopup(themes[i].c, "Colour theme", lines, [["Up/Dn", "preview"], ["Enter", "keep it"], ["Esc", "cancel"]]);
		do k = nextKey(); while (k === "" && bbs.online && !js.terminated);
		if (k == "UP") i = (i + themes.length - 1) % themes.length;
		else if (k == "DOWN") i = (i + 1) % themes.length;
		else if (k == "ENTER") { convolutionSaveTheme(themes[i].key); return; }
		else if (k == "ESC") { show(old); return; }
	}
}
