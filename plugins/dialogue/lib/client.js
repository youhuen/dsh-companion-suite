// dsh-dialogue-viewer — browser half.
//
// Loaded by dsh-client-modules and executed through the vendored cordis
// Loader's lazy-CJS module table (window.__ModuleLoader__.load).
//
// Adds a "对话" entry to the left sidebar and a main panel that replays the
// current DSH conversation as chat bubbles: real user messages on the right,
// assistant replies (text blocks only) on the left. Model reasoning, tool
// calls, and injected system/context messages are intentionally hidden.

window.__ModuleLoader__.load({
	id: "dsh-companion-suite-dialogue",
	factory: (require) => {
		var module = { exports: {} };
		var exports = module.exports;
		Object.defineProperty(exports, Symbol.toStringTag, { value: "Module" });

		const React = require("react");
		const h = React.createElement;
		const { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } = React;

		const NAME = "dsh-companion-suite-dialogue";
		const PANEL_ID = "companion-suite-dialogue";
		// User-facing assistant name and optional pet host are configuration, never hardcoded.
		const DEFAULT_ASSISTANT_NAME = "助手";
		function assistantName() {
			try {
				const raw = window.localStorage.getItem("dsh.companion-suite.assistantName");
				const clean = typeof raw === "string" ? raw.trim().slice(0, 40) : "";
				return clean || DEFAULT_ASSISTANT_NAME;
			} catch (e) { return DEFAULT_ASSISTANT_NAME; }
		}
		const EMPTY_EVENTS = { entries: [] };
		const EMPTY_SESSION = { running: false, pendingSubmissions: [] };
		const noopSubscribe = () => () => {};

		//#region icons
		function Svg(props) {
			return h("svg", {
				width: props.size,
				height: props.size,
				viewBox: "0 0 24 24",
				fill: "none",
				stroke: "currentColor",
				strokeWidth: props.strokeWidth || 1.8,
				strokeLinecap: "round",
				strokeLinejoin: "round",
				"aria-hidden": "true",
				style: { display: "block", flex: "none" }
			}, props.children);
		}

		/** Speech bubbles: the sidebar entry and header mark. */
		function ChatIcon({ size = 18 }) {
			return h(Svg, { size },
				h("path", { d: "M4.5 5.5h15A2.5 2.5 0 0 1 22 8v7.5a2.5 2.5 0 0 1-2.5 2.5H11l-4.6 3.4A.6.6 0 0 1 5.4 21v-3H4.5A2.5 2.5 0 0 1 2 15.5V8a2.5 2.5 0 0 1 2.5-2.5Z" }),
				h("path", { d: "M7.2 10.7h9.6M7.2 14h6" })
			);
		}

		/** Four-point sparkle used as the assistant avatar. */
		function SparkleIcon({ size = 16 }) {
			return h("svg", {
				width: size,
				height: size,
				viewBox: "0 0 24 24",
				fill: "currentColor",
				"aria-hidden": "true",
				style: { display: "block" }
			},
				h("path", { d: "M12 2.6c.35 4.9 2.5 7.05 7.4 7.4-4.9.35-7.05 2.5-7.4 7.4-.35-4.9-2.5-7.05-7.4-7.4 4.9-.35 7.05-2.5 7.4-7.4Z" }),
				h("path", { d: "M19.2 15.6c.16 2.1 1.1 3.04 3.2 3.2-2.1.16-3.04 1.1-3.2 3.2-.16-2.1-1.1-3.04-3.2-3.2 2.1-.16 3.04-1.1 3.2-3.2Z", opacity: 0.75 })
			);
		}

		function ArrowLeftIcon({ size = 15 }) {
			return h(Svg, { size, strokeWidth: 2 },
				h("path", { d: "M19 12H5M11 6l-6 6 6 6" })
			);
		}

		function ArrowDownIcon({ size = 14 }) {
			return h(Svg, { size, strokeWidth: 2 },
				h("path", { d: "M12 5v14M6 13l6 6 6-6" })
			);
		}

		function ArrowUpIcon({ size = 17 }) {
			return h(Svg, { size, strokeWidth: 2.2 },
				h("path", { d: "M12 19V5M6 11l6-6 6 6" })
			);
		}

		/** Picture-frame icon for attaching an image to a message. */
		function ImageIcon({ size = 19 }) {
			return h(Svg, { size, strokeWidth: 1.7 },
				h("rect", { x: 3, y: 4.5, width: 18, height: 15, rx: 3 }),
				h("circle", { cx: 8.4, cy: 9.6, r: 1.5 }),
				h("path", { d: "m4 17 4.7-4.4a1.4 1.4 0 0 1 1.9 0L15 16.5l1.8-1.6a1.4 1.4 0 0 1 1.9 0L21 17" })
			);
		}

		/** Microphone icon for voice dictation. */
		function MicIcon({ size = 19 }) {
			return h(Svg, { size, strokeWidth: 1.7 },
				h("rect", { x: 9, y: 3, width: 6, height: 11, rx: 3 }),
				h("path", { d: "M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21M8.5 21h7" })
			);
		}

		/** Solid stop square shown while recording. */
		function StopIcon({ size = 15 }) {
			return h("svg", {
				width: size, height: size, viewBox: "0 0 24 24", fill: "currentColor",
				"aria-hidden": "true", style: { display: "block", flex: "none" }
			}, h("rect", { x: 5.5, y: 5.5, width: 13, height: 13, rx: 2.8 }));
		}

		function CloseIcon({ size = 11 }) {
			return h(Svg, { size, strokeWidth: 2.4 },
				h("path", { d: "M6 6l12 12M18 6 6 18" })
			);
		}

		function SpinnerIcon({ size = 16 }) {
			return h("svg", {
				width: size, height: size, viewBox: "0 0 24 24", fill: "none",
				"aria-hidden": "true", className: "dsv-spin", style: { display: "block" }
			},
				h("circle", { cx: 12, cy: 12, r: 9, stroke: "currentColor", strokeWidth: 2.4, opacity: 0.25 }),
				h("path", { d: "M21 12a9 9 0 0 0-9-9", stroke: "currentColor", strokeWidth: 2.4, strokeLinecap: "round" })
			);
		}
		//#endregion

		//#region styles
		const CSS = `
.dsv-scroll { scrollbar-width: thin; scrollbar-color: var(--dsw-scrollbar-thumb, rgba(255,255,255,.18)) transparent; }
.dsv-scroll::-webkit-scrollbar { width: 10px; height: 10px; }
.dsv-scroll::-webkit-scrollbar-track { background: transparent; }
.dsv-scroll::-webkit-scrollbar-thumb { background: var(--dsw-scrollbar-thumb, rgba(255,255,255,.16)); border-radius: 999px; border: 3px solid transparent; background-clip: padding-box; }
.dsv-scroll::-webkit-scrollbar-thumb:hover { background: var(--dsw-scrollbar-thumb-hover, rgba(255,255,255,.28)); border: 3px solid transparent; background-clip: padding-box; }
.dsv-btn { cursor: pointer; transition: background .15s ease, border-color .15s ease, transform .1s ease, color .15s ease; }
.dsv-btn:hover { background: var(--dsw-alias-interactive-bg-hover, rgba(255,255,255,.08)) !important; border-color: var(--dsw-alias-border-l3, rgba(255,255,255,.18)) !important; }
.dsv-btn:active { transform: scale(.97); }
.dsv-btn:focus-visible { outline: 2px solid var(--dsw-focus-ring-color, #5b8cff); outline-offset: 2px; }
.dsv-msg { animation: dsvRise .22s ease both; }
@keyframes dsvRise { from { opacity: 0; transform: translateY(6px); } to { opacity: 1; transform: translateY(0); } }
.dsv-dot { display: inline-block; width: 5px; height: 5px; margin: 0 2px; border-radius: 50%; background: currentColor; animation: dsvDot 1.15s infinite ease-in-out; }
.dsv-dot:nth-child(2) { animation-delay: .16s; }
.dsv-dot:nth-child(3) { animation-delay: .32s; }
@keyframes dsvDot { 0%, 70%, 100% { opacity: .25; transform: translateY(0); } 35% { opacity: 1; transform: translateY(-3px); } }
.dsv-md { font-size: 14.5px; line-height: 1.78; color: var(--dsw-alias-label-primary, #eef0f4); word-break: break-word; }
.dsv-md > :first-child { margin-top: 0; }
.dsv-md > :last-child { margin-bottom: 0; }
.dsv-md p { margin: 0 0 .72em; }
.dsv-md h1, .dsv-md h2, .dsv-md h3, .dsv-md h4, .dsv-md h5, .dsv-md h6 { margin: 1em 0 .45em; font-weight: 650; line-height: 1.4; color: var(--dsw-alias-label-primary, #f5f6f8); }
.dsv-md h1 { font-size: 1.36em; }
.dsv-md h2 { font-size: 1.22em; }
.dsv-md h3 { font-size: 1.1em; }
.dsv-md h4, .dsv-md h5, .dsv-md h6 { font-size: 1em; }
.dsv-md strong { font-weight: 650; color: var(--dsw-alias-label-primary, #fff); }
.dsv-md a { color: var(--dsw-alias-state-business-primary, #7aa7ff); text-decoration: underline; text-underline-offset: 2px; }
.dsv-md code { font-family: "Cascadia Code", Consolas, "JetBrains Mono", ui-monospace, monospace; }
.dsv-md :not(pre) > code { padding: 1px 5px; border-radius: 5px; font-size: .9em; background: var(--dsw-alias-bg-layer-2, rgba(255,255,255,.08)); border: 1px solid var(--dsw-alias-border-l1, rgba(255,255,255,.06)); }
.dsv-md pre { margin: .7em 0; padding: 12px 14px; border-radius: 10px; overflow-x: auto; background: var(--dsw-alias-bg-layer-1, #1b1c20); border: 1px solid var(--dsw-alias-border-l1, rgba(255,255,255,.07)); font-size: 13px; line-height: 1.62; }
.dsv-md pre code { white-space: pre; }
.dsv-md ul, .dsv-md ol { margin: .35em 0 .8em; padding-left: 1.55em; }
.dsv-md li { margin: .26em 0; }
.dsv-md blockquote { margin: .65em 0; padding: .1em 0 .1em .95em; border-left: 3px solid var(--dsw-alias-border-l3, rgba(255,255,255,.2)); color: var(--dsw-alias-label-secondary, #c5c8d0); }
.dsv-md hr { margin: 1.05em 0; border: 0; border-top: 1px solid var(--dsw-alias-border-l2, rgba(255,255,255,.1)); }
.dsv-composer { transition: border-color .15s ease, box-shadow .15s ease; }
.dsv-composer:focus-within { border-color: var(--dsw-alias-state-business-primary, #5b8cff) !important; box-shadow: 0 0 0 3px rgba(91,140,255,.12), 0 8px 28px rgba(0,0,0,.28) !important; }
.dsv-composer textarea { scrollbar-width: thin; scrollbar-color: var(--dsw-scrollbar-thumb, rgba(255,255,255,.18)) transparent; }
.dsv-composer textarea::placeholder { color: var(--dsw-alias-label-tertiary, #8f939d); opacity: .9; }
.dsv-iconbtn, .dsv-sendbtn, .dsv-remove { cursor: pointer; transition: background .15s ease, color .15s ease, transform .1s ease, opacity .15s ease, filter .15s ease; }
.dsv-iconbtn:hover:not(:disabled) { background: var(--dsw-alias-interactive-bg-hover, rgba(255,255,255,.08)) !important; color: var(--dsw-alias-label-primary, #eef0f4) !important; }
.dsv-iconbtn:active:not(:disabled), .dsv-sendbtn:active:not(:disabled), .dsv-remove:active { transform: scale(.93); }
.dsv-iconbtn:disabled, .dsv-sendbtn:disabled { cursor: default; }
.dsv-iconbtn:focus-visible, .dsv-sendbtn:focus-visible, .dsv-remove:focus-visible { outline: 2px solid var(--dsw-focus-ring-color, #5b8cff); outline-offset: 2px; }
.dsv-sendbtn:hover:not(:disabled) { filter: brightness(1.1); }
.dsv-sendbtn:disabled { opacity: .55; }
.dsv-remove:hover { background: rgba(0,0,0,.82) !important; color: #fff !important; }
.dsv-spin { animation: dsvSpin .8s linear infinite; }
@keyframes dsvSpin { to { transform: rotate(360deg); } }
.dsv-micbtn.is-recording { color: #ff7b7b !important; background: rgba(255,92,92,.16) !important; }
.dsv-micbtn.is-recording:hover:not(:disabled) { background: rgba(255,92,92,.24) !important; color: #ff9494 !important; }
.dsv-voice-dot { display: inline-block; width: 7px; height: 7px; border-radius: 50%; background: #ff6b6b; box-shadow: 0 0 0 0 rgba(255,92,92,.55); animation: dsvPulse 1.25s ease-out infinite; flex: none; }
@keyframes dsvPulse { 0% { box-shadow: 0 0 0 0 rgba(255,92,92,.55); } 70% { box-shadow: 0 0 0 6px rgba(255,92,92,0); } 100% { box-shadow: 0 0 0 0 rgba(255,92,92,0); } }
.dsv-voice-cancel { cursor: pointer; border: none; background: transparent; color: var(--dsw-alias-label-tertiary, #8f939d); font: inherit; font-size: 12px; padding: 2px 6px; border-radius: 6px; }
.dsv-voice-cancel:hover { color: var(--dsw-alias-label-primary, #eef0f4); background: var(--dsw-alias-interactive-bg-hover, rgba(255,255,255,.08)); }
.dsv-voice-cancel:focus-visible { outline: 2px solid var(--dsw-focus-ring-color, #5b8cff); outline-offset: 1px; }
`;
		//#endregion

		//#region data shaping
		function blockText(blocks) {
			if (typeof blocks === "string") return blocks;
			if (!Array.isArray(blocks)) return "";
			return blocks
				.filter((b) => b && (b.type === "text" || b.type === "output_text" || b.type === "output-text") && typeof b.text === "string")
				.map((b) => b.text)
				.join("\n");
		}

		function collectMessages(entries) {
			const out = [];
			if (!Array.isArray(entries)) return out;
			for (const entry of entries) {
				const ev = entry && entry.event ? entry.event : entry;
				if (!ev || typeof ev !== "object") continue;
				if (ev.type === "user/message") {
					const d = ev.data || {};
					// Only the partner's own messages. Skip approval prompts,
					// runtime-context, skill catalogs, memory and time notes.
					if (!d.source || d.source.kind !== "user") continue;
					const blocks = Array.isArray(d.content) ? d.content : [];
					const text = blockText(blocks).trim();
					let images = 0;
					let files = 0;
					for (const b of blocks) {
						if (!b) continue;
						if (b.type === "image") images += 1;
						else if (b.type === "file" || b.type === "attachment") files += 1;
					}
					if (!text && !images && !files) continue;
					out.push({
						id: "u:" + String(ev.seq),
						role: "user",
						text,
						images,
						files,
						time: ev.time,
						rpcId: typeof d.source.rpcId === "string" ? d.source.rpcId : "",
						msgId: typeof d.id === "string" ? d.id : ""
					});
				} else if (ev.type === "assistant/message") {
					const msg = (ev.data && ev.data.message) || {};
					// Text blocks only: reasoning and tool-call blocks stay hidden.
					const text = blockText(msg.content).trim();
					if (!text) continue;
					out.push({ id: "a:" + String(ev.seq), role: "assistant", text, time: ev.time });
				}
			}
			return out;
		}

		/**
		 * Messages already accepted by the session but still waiting in the
		 * server-side inbox (next-turn / next-step). They only become
		 * user/message events once the agent picks them up, so replay the
		 * agent/inbox/spliced events to show them as "排队中..." meanwhile.
		 */
		function collectInboxRows(entries) {
			const out = [];
			if (!Array.isArray(entries)) return out;
			const inbox = { "next-turn": [], "next-step": [] };
			const firstTime = new Map();
			const keysOf = (msg) => {
				const keys = [];
				if (!msg || typeof msg !== "object") return keys;
				if (typeof msg.id === "string" && msg.id) keys.push(msg.id);
				const rpcId = msg.source && typeof msg.source.rpcId === "string" ? msg.source.rpcId : "";
				if (rpcId) keys.push(rpcId);
				return keys;
			};
			for (const entry of entries) {
				const ev = entry && entry.event ? entry.event : entry;
				if (!ev || typeof ev !== "object" || ev.type !== "agent/inbox/spliced") continue;
				const d = ev.data || {};
				const target = d.target;
				if (target !== "next-turn" && target !== "next-step") continue;
				const inserted = Array.isArray(d.inserted) ? d.inserted : [];
				const removedCount = typeof d.removedCount === "number" && d.removedCount > 0 ? d.removedCount : 0;
				const arr = inbox[target];
				const start = typeof d.start === "number" && d.start > 0 ? Math.min(Math.floor(d.start), arr.length) : 0;
				for (const msg of inserted) {
					for (const key of keysOf(msg)) {
						if (!firstTime.has(key)) firstTime.set(key, typeof ev.time === "number" ? ev.time : null);
					}
				}
				arr.splice(start, removedCount, ...inserted);
			}
			const seen = new Set();
			for (const target of ["next-turn", "next-step"]) {
				for (const msg of inbox[target]) {
					if (!msg || typeof msg !== "object") continue;
					const source = msg.source || {};
					if (source.kind !== "user") continue;
					if (msg.role && msg.role !== "user") continue;
					const blocks = Array.isArray(msg.content) ? msg.content : [];
					const text = blockText(blocks).trim();
					const attachments = [];
					for (const b of blocks) {
						if (!b) continue;
						if (b.type === "image") attachments.push({ type: "image" });
						else if (b.type === "file" || b.type === "attachment") attachments.push({ type: "file" });
					}
					if (!text && attachments.length === 0) continue;
					const keys = keysOf(msg);
					if (keys.some((key) => seen.has(key))) continue;
					for (const key of keys) seen.add(key);
					const rpcId = typeof source.rpcId === "string" ? source.rpcId : "";
					const msgId = typeof msg.id === "string" ? msg.id : "";
					let time = null;
					for (const key of keys) {
						if (firstTime.get(key) !== null && firstTime.get(key) !== undefined) { time = firstTime.get(key); break; }
					}
					out.push({
						requestId: rpcId || msgId || ("queued:" + String(out.length)),
						msgId,
						placement: "queued",
						time,
						text,
						images: attachments.filter((a) => a.type === "image").length,
						files: attachments.filter((a) => a.type === "file").length,
						attachments
					});
				}
			}
			out.sort((a, b) => (a.time == null ? Number.MAX_SAFE_INTEGER : a.time) - (b.time == null ? Number.MAX_SAFE_INTEGER : b.time));
			return out;
		}

		function collectTitle(entries) {
			let title = "";
			if (!Array.isArray(entries)) return title;
			for (const entry of entries) {
				const ev = entry && entry.event ? entry.event : entry;
				if (ev && ev.type === "session/title" && ev.data && typeof ev.data.title === "string" && ev.data.title.trim()) {
					title = ev.data.title.trim();
				}
			}
			return title;
		}

		function pad2(n) {
			return n < 10 ? "0" + n : String(n);
		}

		function formatTime(ms) {
			if (typeof ms !== "number" || !isFinite(ms)) return "";
			const d = new Date(ms);
			const now = new Date();
			const hm = pad2(d.getHours()) + ":" + pad2(d.getMinutes());
			const sameDay = d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth() && d.getDate() === now.getDate();
			if (sameDay) return hm;
			const sameYear = d.getFullYear() === now.getFullYear();
			return (sameYear ? "" : d.getFullYear() + "年") + (d.getMonth() + 1) + "月" + d.getDate() + "日 " + hm;
		}
		//#endregion

		//#region lightweight markdown
		const INLINE_RE = /(\*\*[^*\n]+\*\*|`[^`\n]+`|\[[^\]\n]+\]\(https?:\/\/[^)\s]+\)|\n)/g;
		const HEADING_RE = /^(#{1,6})\s+(.*)$/;
		const LIST_RE = /^(\s*)([-*+]|\d+[.)])\s+(.*)$/;
		const QUOTE_RE = /^>\s?(.*)$/;
		const HR_RE = /^\s*(?:-{3,}|\*{3,}|_{3,})\s*$/;
		const FENCE_RE = /^\s*```/;

		function isBlockStart(line) {
			return FENCE_RE.test(line) || HEADING_RE.test(line) || LIST_RE.test(line) || QUOTE_RE.test(line) || HR_RE.test(line);
		}

		function renderInline(text) {
			const out = [];
			let last = 0;
			let key = 0;
			INLINE_RE.lastIndex = 0;
			let m;
			while ((m = INLINE_RE.exec(text)) !== null) {
				if (m.index > last) out.push(text.slice(last, m.index));
				const tok = m[0];
				if (tok === "\n") {
					out.push(h("br", { key: "br" + key++ }));
				} else if (tok.startsWith("**")) {
					out.push(h("strong", { key: "b" + key++ }, tok.slice(2, -2)));
				} else if (tok.startsWith("`")) {
					out.push(h("code", { key: "c" + key++ }, tok.slice(1, -1)));
				} else {
					const mm = /^\[([^\]]+)\]\(([^)]+)\)$/.exec(tok);
					out.push(h("a", { key: "l" + key++, href: mm[2], target: "_blank", rel: "noopener noreferrer" }, mm[1]));
				}
				last = m.index + tok.length;
			}
			if (last < text.length) out.push(text.slice(last));
			return out;
		}

		function renderMarkdown(source) {
			const lines = String(source).replace(/\r\n?/g, "\n").split("\n");
			const blocks = [];
			let i = 0;
			let key = 0;
			while (i < lines.length) {
				const line = lines[i];
				if (!line.trim()) { i += 1; continue; }

				if (FENCE_RE.test(line)) {
					const fenceIndent = (line.match(/^\s*/) || [""])[0].length;
					const code = [];
					i += 1;
					while (i < lines.length && !FENCE_RE.test(lines[i])) {
						code.push(lines[i].replace(new RegExp("^\\s{0," + fenceIndent + "}"), ""));
						i += 1;
					}
					if (i < lines.length) i += 1;
					blocks.push(h("pre", { key: "pre" + key++ }, h("code", null, code.join("\n"))));
					continue;
				}

				const heading = HEADING_RE.exec(line);
				if (heading) {
					const level = Math.min(6, heading[1].length);
					blocks.push(h("h" + level, { key: "h" + key++ }, renderInline(heading[2])));
					i += 1;
					continue;
				}

				if (HR_RE.test(line)) {
					blocks.push(h("hr", { key: "hr" + key++ }));
					i += 1;
					continue;
				}

				const list = LIST_RE.exec(line);
				if (list) {
					const ordered = /\d/.test(list[2]);
					const items = [];
					while (i < lines.length) {
						const m = LIST_RE.exec(lines[i]);
						if (!m || /\d/.test(m[2]) !== ordered) break;
						items.push(h("li", { key: "li" + key++ }, renderInline(m[3])));
						i += 1;
					}
					blocks.push(h(ordered ? "ol" : "ul", { key: "list" + key++ }, items));
					continue;
				}

				if (QUOTE_RE.test(line)) {
					const quote = [];
					while (i < lines.length) {
						const m = QUOTE_RE.exec(lines[i]);
						if (!m) break;
						quote.push(m[1]);
						i += 1;
					}
					blocks.push(h("blockquote", { key: "q" + key++ }, h("p", null, renderInline(quote.join("\n")))));
					continue;
				}

				const para = [];
				while (i < lines.length && lines[i].trim() && (para.length === 0 || !isBlockStart(lines[i]))) {
					para.push(lines[i]);
					i += 1;
				}
				blocks.push(h("p", { key: "p" + key++ }, renderInline(para.join("\n"))));
			}
			return blocks;
		}
		//#endregion

		const C = {
			primary: "var(--dsw-alias-label-primary, #eef0f4)",
			secondary: "var(--dsw-alias-label-secondary, #c5c8d0)",
			tertiary: "var(--dsw-alias-label-tertiary, #8f939d)",
			bg: "var(--dsw-alias-bg-base, #131314)",
			layer1: "var(--dsw-alias-bg-layer-1, #1b1b1d)",
			layer2: "var(--dsw-alias-bg-layer-2, #25262a)",
			border1: "var(--dsw-alias-border-l1, rgba(255,255,255,.07))",
			border2: "var(--dsw-alias-border-l2, rgba(255,255,255,.11))",
			accent: "var(--dsw-alias-state-business-primary, #5b8cff)",
			green: "var(--dsw-alias-state-success-primary, #3fcf8e)"
		};

		function SidebarEntry(props) {
			return h(ChatIcon, { size: props && props.size ? props.size : 18 });
		}

		function EmptyState({ icon, title, hint, action }) {
			return h("div", {
				style: {
					flex: 1,
					display: "flex",
					flexDirection: "column",
					alignItems: "center",
					justifyContent: "center",
					textAlign: "center",
					gap: 8,
					padding: "48px 24px",
					color: C.tertiary
				}
			},
				h("div", {
					style: {
						width: 52, height: 52, borderRadius: 16,
						display: "flex", alignItems: "center", justifyContent: "center",
						background: C.layer1, border: "1px solid " + C.border2,
						color: C.secondary, marginBottom: 6
					}
				}, icon),
				h("div", { style: { fontSize: 15, fontWeight: 600, color: C.primary } }, title),
				hint ? h("div", { style: { fontSize: 13, lineHeight: 1.7, maxWidth: 360 } }, hint) : null,
				action || null
			);
		}

		function MessageRow({ msg }) {
			const time = formatTime(msg.time);
			if (msg.role === "user") {
				return h("div", {
					className: "dsv-msg",
					style: { display: "flex", flexDirection: "column", alignItems: "flex-end", gap: 5, alignSelf: "flex-end", maxWidth: "82%" }
				},
					h("div", { style: { fontSize: 11.5, color: C.tertiary, paddingRight: 4 } }, time),
					h("div", {
						style: {
							background: "var(--dsw-alias-bg-layer-2, #26272b)",
							border: "1px solid " + C.border1,
							color: C.primary,
							borderRadius: "18px 18px 6px 18px",
							padding: "10px 15px",
							fontSize: 14.5,
							lineHeight: 1.68,
							whiteSpace: "pre-wrap",
							wordBreak: "break-word",
							maxWidth: "100%",
							boxSizing: "border-box"
						}
					},
						msg.text ? h("span", null, msg.text) : null,
						msg.images || msg.files
							? h("div", {
								style: {
									display: "flex", flexWrap: "wrap", gap: 6,
									marginTop: msg.text ? 8 : 0
								}
							},
								msg.images ? h("span", { style: chipStyle }, "图片 ×" + msg.images) : null,
								msg.files ? h("span", { style: chipStyle }, "附件 ×" + msg.files) : null
							)
							: null
					)
				);
			}
			return h("div", {
				className: "dsv-msg",
				style: { display: "flex", alignItems: "flex-start", gap: 12, alignSelf: "flex-start", maxWidth: "100%" }
			},
				h("div", {
					style: {
						flex: "none", width: 30, height: 30, borderRadius: "50%",
						display: "flex", alignItems: "center", justifyContent: "center",
						marginTop: 1, color: "#fff",
						background: "linear-gradient(135deg, #4f7cff 0%, #7b5cff 100%)",
						boxShadow: "0 2px 8px rgba(79,124,255,.28)"
					}
				}, h(SparkleIcon, { size: 16 })),
				h("div", { style: { minWidth: 0, flex: 1 } },
					h("div", {
						style: {
							display: "flex", alignItems: "baseline", gap: 8,
							fontSize: 12, color: C.tertiary, marginBottom: 3, lineHeight: 1.4
						}
					},
						h("span", { style: { color: C.secondary, fontWeight: 600, fontSize: 12.5 } }, assistantName()),
						time ? h("span", null, time) : null
					),
					h("div", { className: "dsv-md" }, renderMarkdown(msg.text))
				)
			);
		}

		const chipStyle = {
			display: "inline-flex", alignItems: "center", gap: 4,
			fontSize: 11.5, lineHeight: 1.4, padding: "2px 8px", borderRadius: 999,
			background: "var(--dsw-alias-bg-layer-1, rgba(255,255,255,.06))",
			border: "1px solid " + C.border2,
			color: C.secondary
		};

		function TypingRow() {
			return h("div", {
				className: "dsv-msg",
				style: { display: "flex", alignItems: "flex-start", gap: 12, alignSelf: "flex-start" }
			},
				h("div", {
					style: {
						flex: "none", width: 30, height: 30, borderRadius: "50%",
						display: "flex", alignItems: "center", justifyContent: "center",
						color: "#fff",
						background: "linear-gradient(135deg, #4f7cff 0%, #7b5cff 100%)"
					}
				}, h(SparkleIcon, { size: 16 })),
				h("div", {
					style: {
						display: "flex", alignItems: "center", gap: 8,
						minHeight: 30, fontSize: 13, color: C.tertiary
					}
				},
					h("span", { style: { display: "inline-flex", alignItems: "center", height: 20, color: C.accent } },
						h("i", { className: "dsv-dot" }),
						h("i", { className: "dsv-dot" }),
						h("i", { className: "dsv-dot" })
					),
					h("span", null, "正在想怎么回…")
				)
			);
		}

		//#region composer
		const IMAGE_MEDIA_TYPES = ["image/png", "image/jpeg", "image/webp", "image/gif"];
		const IMAGE_EXT_TYPES = { png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", webp: "image/webp", gif: "image/gif" };
		const MAX_IMAGE_BYTES = 20 * 1024 * 1024;
		const MAX_PENDING_IMAGES = 8;

		function normalizeImageType(file) {
			const type = String((file && file.type) || "").toLowerCase();
			if (IMAGE_MEDIA_TYPES.indexOf(type) >= 0) return type;
			if (type && type !== "application/octet-stream") return null;
			const name = String((file && file.name) || "").toLowerCase();
			const dot = name.lastIndexOf(".");
			return dot < 0 ? null : (IMAGE_EXT_TYPES[name.slice(dot + 1)] || null);
		}

		function readFileAsBase64(file) {
			return new Promise((resolve, reject) => {
				let reader;
				try { reader = new FileReader(); } catch (e) { reject(e); return; }
				reader.onload = () => {
					const url = typeof reader.result === "string" ? reader.result : "";
					const comma = url.indexOf(",");
					if (comma < 0) { reject(new Error("图片读取失败")); return; }
					resolve(url.slice(comma + 1));
				};
				reader.onerror = () => reject(reader.error || new Error("图片读取失败"));
				reader.readAsDataURL(file);
			});
		}

		/** Optimistic echo of a submission that the server has not confirmed yet. */
		function PendingRow({ sub }) {
			const attachments = Array.isArray(sub.attachments) ? sub.attachments : [];
			let images = 0;
			let files = 0;
			for (const a of attachments) {
				if (!a) continue;
				if (a.type === "image") images += 1;
				else if (a.type === "file") files += 1;
			}
			const text = typeof sub.text === "string" ? sub.text.trim() : "";
			const status = sub.placement === "queued" ? "排队中…" : sub.placement === "steering" ? "插队发送中…" : "发送中…";
			return h("div", {
				className: "dsv-msg",
				style: { display: "flex", flexDirection: "column", alignItems: "flex-end", gap: 5, alignSelf: "flex-end", maxWidth: "82%" }
			},
				h("div", { style: { display: "flex", alignItems: "center", gap: 8, fontSize: 11.5, color: C.tertiary, paddingRight: 4 } },
					h("span", null, status),
					h("span", null, formatTime(sub.time))
				),
				h("div", {
					style: {
						background: "var(--dsw-alias-bg-layer-2, #26272b)",
						border: "1px solid " + C.border2,
						color: C.primary,
						borderRadius: "18px 18px 6px 18px",
						padding: "10px 15px",
						fontSize: 14.5,
						lineHeight: 1.68,
						whiteSpace: "pre-wrap",
						wordBreak: "break-word",
						maxWidth: "100%",
						boxSizing: "border-box",
						opacity: sub.placement === "queued" ? 0.82 : 1
					}
				},
					text ? h("span", null, text) : null,
					images || files
						? h("div", { style: { display: "flex", flexWrap: "wrap", gap: 6, marginTop: text ? 8 : 0 } },
							images ? h("span", { style: chipStyle }, "图片 ×" + images) : null,
							files ? h("span", { style: chipStyle }, "附件 ×" + files) : null
						)
						: null
				)
			);
		}

		//#region voice input
		/** Longest recording sent for recognition (the service accepts up to 120s). */
		const VOICE_MAX_SECONDS = 110;
		const VOICE_SAMPLE_RATE = 16000;

		class VoiceRecordingError extends Error {
			constructor(kind) {
				super(kind);
				this.name = "VoiceRecordingError";
				this.kind = kind;
			}
		}

		/** Encode mono float samples as a 16 kHz 16-bit PCM RIFF/WAVE file. */
		function encodeWave(samples) {
			const dataLength = samples.length * 2;
			const buffer = new ArrayBuffer(44 + dataLength);
			const view = new DataView(buffer);
			const writeAscii = (offset, value) => {
				for (let i = 0; i < value.length; i++) view.setUint8(offset + i, value.charCodeAt(i));
			};
			writeAscii(0, "RIFF");
			view.setUint32(4, 36 + dataLength, true);
			writeAscii(8, "WAVE");
			writeAscii(12, "fmt ");
			view.setUint32(16, 16, true);
			view.setUint16(20, 1, true);
			view.setUint16(22, 1, true);
			view.setUint32(24, VOICE_SAMPLE_RATE, true);
			view.setUint32(28, VOICE_SAMPLE_RATE * 2, true);
			view.setUint16(32, 2, true);
			view.setUint16(34, 16, true);
			writeAscii(36, "data");
			view.setUint32(40, dataLength, true);
			for (let i = 0; i < samples.length; i++) {
				const sample = Math.max(-1, Math.min(1, samples[i]));
				view.setInt16(44 + i * 2, sample < 0 ? sample * 32768 : sample * 32767, true);
			}
			return new Uint8Array(buffer);
		}

		function bytesToBase64(bytes) {
			let binary = "";
			const chunk = 8192;
			for (let i = 0; i < bytes.length; i += chunk) {
				binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
			}
			return btoa(binary);
		}

		/**
		 * One microphone recording. Captures with MediaRecorder, then resamples
		 * the clip to 16 kHz mono WAVE in the browser - no audio leaves the
		 * machine until the caller sends it to DSH's own speech service.
		 */
		class VoiceCapture {
			constructor() {
				this.stream = null;
				this.context = null;
				this.recorder = null;
				this.chunks = [];
				this.onError = null;
				this.disposed = false;
				this.pendingReject = null;
			}

			async start(onError) {
				this.onError = onError || null;
				if (this.disposed) throw new VoiceRecordingError("cancelled");
				const media = typeof navigator !== "undefined" ? navigator.mediaDevices : null;
				const AudioCtor = typeof window !== "undefined" && (window.AudioContext || window.webkitAudioContext);
				const Recorder = typeof MediaRecorder !== "undefined" ? MediaRecorder : (typeof window !== "undefined" ? window.MediaRecorder : null);
				if (!media || typeof media.getUserMedia !== "function" || typeof AudioCtor !== "function" || typeof Recorder !== "function") {
					throw new VoiceRecordingError("unavailable");
				}
				let stream;
				try {
					stream = await media.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true }, video: false });
				} catch (error) {
					const name = error && error.name;
					if (name === "NotAllowedError" || name === "PermissionDeniedError" || name === "SecurityError") throw new VoiceRecordingError("permission");
					if (name === "NotFoundError" || name === "DevicesNotFoundError" || name === "OverconstrainedError") throw new VoiceRecordingError("deviceMissing");
					if (name === "NotReadableError" || name === "TrackStartError") throw new VoiceRecordingError("busy");
					if (name === "AbortError") throw new VoiceRecordingError(error && error.message === "cancelled" ? "cancelled" : "interrupted");
					throw error;
				}
				if (this.disposed) {
					for (const track of stream.getTracks()) { try { track.stop(); } catch (e) { /* ignore */ } }
					throw new VoiceRecordingError("cancelled");
				}
				this.stream = stream;
				const fail = () => {
					if (this.disposed) return;
					const report = this.onError;
					void this.dispose();
					if (report) { try { report(new VoiceRecordingError("interrupted")); } catch (e) { /* ignore */ } }
				};
				for (const track of stream.getAudioTracks ? stream.getAudioTracks() : stream.getTracks()) {
					track.addEventListener("ended", fail);
				}
				try {
					this.context = new AudioCtor();
					this.recorder = new Recorder(stream);
				} catch (error) {
					await this.dispose();
					throw new VoiceRecordingError("unavailable");
				}
				this.recorder.ondataavailable = (event) => { if (event.data && event.data.size > 0) this.chunks.push(event.data); };
				this.recorder.onerror = fail;
				try {
					this.recorder.start();
				} catch (error) {
					await this.dispose();
					throw new VoiceRecordingError("unavailable");
				}
			}

			stop(maxSeconds) {
				return new Promise((resolve, reject) => {
					const recorder = this.recorder;
					if (this.disposed || !recorder) { reject(new VoiceRecordingError("cancelled")); return; }
					const limit = Number.isFinite(maxSeconds) && maxSeconds > 0 ? maxSeconds : VOICE_MAX_SECONDS;
					let settled = false;
					const settle = (fn, value) => {
						if (settled) return;
						settled = true;
						if (this.pendingReject === rejectFn) this.pendingReject = null;
						fn(value);
					};
					const rejectFn = (error) => settle(reject, error);
					this.pendingReject = rejectFn;
					recorder.onstop = async () => {
						try {
							const type = (recorder.mimeType || (this.chunks[0] && this.chunks[0].type) || "audio/webm");
							const blob = new Blob(this.chunks, { type });
							if (blob.size === 0) throw new VoiceRecordingError("empty");
							const decoded = await this.context.decodeAudioData(await blob.arrayBuffer());
							if (this.disposed) throw new VoiceRecordingError("cancelled");
							if (!decoded || !decoded.duration || !Number.isFinite(decoded.duration)) throw new VoiceRecordingError("empty");
							const seconds = Math.min(decoded.duration, limit);
							const length = Math.max(1, Math.floor(seconds * VOICE_SAMPLE_RATE));
							const OfflineCtor = window.OfflineAudioContext || window.webkitOfflineAudioContext;
							let rendered;
							if (typeof OfflineCtor === "function") {
								const offline = new OfflineCtor(1, length, VOICE_SAMPLE_RATE);
								const source = offline.createBufferSource();
								source.buffer = decoded;
								source.connect(offline.destination);
								source.start(0);
								rendered = await offline.startRendering();
							} else {
								rendered = decoded;
							}
							const channel = rendered.getChannelData ? rendered.getChannelData(0) : rendered;
							const wave = encodeWave(channel.length > length ? channel.subarray(0, length) : channel);
							settle(resolve, wave);
						} catch (error) {
							settle(reject, error instanceof VoiceRecordingError ? error : new VoiceRecordingError("decode"));
						} finally {
							await this.dispose();
						}
					};
					try {
						if (recorder.state === "inactive") throw new VoiceRecordingError("empty");
						recorder.stop();
					} catch (error) {
						settle(reject, error instanceof VoiceRecordingError ? error : new VoiceRecordingError("empty"));
						void this.dispose();
					}
				});
			}

			async dispose() {
				if (this.disposed) return;
				this.disposed = true;
				const pending = this.pendingReject;
				this.pendingReject = null;
				if (pending) { try { pending(new VoiceRecordingError("cancelled")); } catch (e) { /* ignore */ } }
				const recorder = this.recorder;
				if (recorder) {
					recorder.ondataavailable = null;
					recorder.onstop = null;
					recorder.onerror = null;
					try { if (recorder.state !== "inactive") recorder.stop(); } catch (e) { /* ignore */ }
				}
				this.recorder = null;
				if (this.stream) {
					for (const track of this.stream.getTracks()) { try { track.stop(); } catch (e) { /* ignore */ } }
				}
				this.stream = null;
				this.chunks = [];
				const context = this.context;
				this.context = null;
				if (context && context.state !== "closed") {
					try { await context.close(); } catch (e) { /* ignore */ }
				}
			}
		}

		function describeRecordingError(error) {
			const kind = error instanceof VoiceRecordingError ? error.kind : error && error.name;
			switch (kind) {
				case "permission": return "无法使用麦克风：请在系统隐私设置里允许 DeepSeek Harness 访问麦克风。";
				case "deviceMissing": return "没找到可用的麦克风，检查一下设备有没有接好。";
				case "busy": return "麦克风被其他程序占用，或者暂时打不开。";
				case "unavailable": return "当前环境不支持录音，需要麦克风、AudioContext 和 MediaRecorder。";
				case "interrupted": return "录音被中断了，可能是麦克风被拔出或被其他程序占用。";
				case "empty": return "没有录到声音，再试一次吧。";
				case "decode": return "这段录音没能处理好，再说一次试试。";
				case "cancelled": return "";
				default: return "录音失败" + (error && error.message ? "：" + error.message : "。");
			}
		}

		function describeSpeechError(error) {
			const raw = error || {};
			const details = raw.details || {};
			const code = details.code || (typeof raw.code === "string" && raw.code.indexOf("/") < 0 ? raw.code : "");
			const hints = {
				"sign-in-required": "语音识别服务需要先登录 DeepSeek 账号。",
				"api-key-invalid": "语音识别服务的 API Key 无效，去插件设置里检查一下。",
				"rate-limited": "语音识别请求太频繁了，稍等几秒再试。",
				"quota-exceeded": "语音识别额度用完了。",
				"service-unavailable": "语音识别服务暂时不可用，检查一下 DSH 的语音输入插件有没有启用。",
				"invalid-audio": "这段录音没能被识别（格式或时长不被接受），再说一次试试。",
				"timeout": "语音识别超时了，再试一次吧。",
				"service-error": "语音识别服务出错了，稍后再试。"
			};
			if (hints[code]) return hints[code];
			const message = typeof error === "string" ? error : (raw.message || "");
			return "语音识别失败" + (message ? "：" + message : "。");
		}
		//#endregion

		/**
		 * Message box at the bottom of the dialogue panel. Text goes through the
		 * running session's own prompt gateway, so it reaches the very same agent
		 * as a message typed in the regular DSH conversation view.
		 */
		function Composer({ binding, running, onSent, getSpeech }) {
			const [text, setText] = useState("");
			const [images, setImages] = useState([]);
			const [sending, setSending] = useState(false);
			const [notice, setNotice] = useState(null);
			const [voicePhase, setVoicePhase] = useState("idle");
			const sendingRef = useRef(false);
			const fileRef = useRef(null);
			const textareaRef = useRef(null);
			const urlsRef = useRef(null);
			if (urlsRef.current === null) urlsRef.current = new Set();
			const imageIdRef = useRef(0);
			const voiceRef = useRef(null);
			const voiceGenRef = useRef(0);

			useEffect(() => () => {
				for (const url of urlsRef.current) {
					try { URL.revokeObjectURL(url); } catch (e) { /* ignore */ }
				}
				urlsRef.current.clear();
			}, []);

			// Never leave the microphone open when the panel or session goes away.
			useEffect(() => () => {
				voiceGenRef.current++;
				const active = voiceRef.current;
				voiceRef.current = null;
				if (active) {
					try { active.abort.abort(); } catch (e) { /* ignore */ }
					try {
						const pending = active.capture.dispose();
						if (pending && pending.catch) pending.catch(() => {});
					} catch (e) { /* ignore */ }
				}
			}, []);

			useEffect(() => {
				const el = textareaRef.current;
				if (!el) return;
				el.style.height = "auto";
				const full = el.scrollHeight || 0;
				el.style.height = Math.min(180, Math.max(34, full)) + "px";
				el.style.overflowY = full > 180 ? "auto" : "hidden";
			}, [text]);

			const addFiles = useCallback((fileList) => {
				if (sendingRef.current || voiceRef.current) return;
				const incoming = Array.from(fileList || []);
				if (incoming.length === 0) return;
				const accepted = [];
				let problem = null;
				for (const file of incoming) {
					if (!file) continue;
					const mediaType = normalizeImageType(file);
					if (!mediaType) {
						problem = "只支持 PNG / JPEG / WebP / GIF 图片" + (file.name ? "：" + file.name : "");
						continue;
					}
					if (typeof file.size === "number" && file.size > MAX_IMAGE_BYTES) {
						problem = "图片不能超过 20MB" + (file.name ? "：" + file.name : "");
						continue;
					}
					if (images.length + accepted.length >= MAX_PENDING_IMAGES) {
						problem = "一次最多附 " + MAX_PENDING_IMAGES + " 张图片";
						break;
					}
					let previewUrl = "";
					try { previewUrl = URL.createObjectURL(file); } catch (e) { previewUrl = ""; }
					if (previewUrl) urlsRef.current.add(previewUrl);
					accepted.push({
						id: "img-" + String(++imageIdRef.current),
						file,
						name: file.name || "图片",
						mediaType,
						previewUrl
					});
				}
				if (accepted.length > 0) setImages((prev) => prev.concat(accepted));
				setNotice(problem);
			}, [images.length]);

			const removeImage = useCallback((id) => {
				if (sendingRef.current) return;
				setImages((prev) => {
					const hit = prev.find((img) => img.id === id);
					if (hit && hit.previewUrl) {
						try { URL.revokeObjectURL(hit.previewUrl); } catch (e) { /* ignore */ }
						urlsRef.current.delete(hit.previewUrl);
					}
					return prev.filter((img) => img.id !== id);
				});
				setNotice(null);
			}, []);

			const cancelVoice = useCallback(() => {
				voiceGenRef.current++;
				const active = voiceRef.current;
				voiceRef.current = null;
				if (active) {
					try { active.abort.abort(); } catch (e) { /* ignore */ }
					try {
						const pending = active.capture.dispose();
						if (pending && pending.catch) pending.catch(() => {});
					} catch (e) { /* ignore */ }
				}
				setVoicePhase("idle");
			}, []);

			const startVoice = useCallback(async () => {
				if (voiceRef.current || sendingRef.current || !binding || !binding.session) return;
				const speech = getSpeech ? getSpeech() : null;
				if (!speech || typeof speech.transcribe !== "function") {
					setNotice("语音输入服务还没就绪：请确认 DSH 的「语音输入」插件已经启用。");
					return;
				}
				const gen = ++voiceGenRef.current;
				const capture = new VoiceCapture();
				const abort = new AbortController();
				const active = { capture, abort, phase: "requesting" };
				voiceRef.current = active;
				setNotice(null);
				setVoicePhase("requesting");
				try {
					await capture.start((failure) => {
						if (gen !== voiceGenRef.current || voiceRef.current !== active) return;
						voiceRef.current = null;
						setVoicePhase("idle");
						const message = describeRecordingError(failure);
						if (message) setNotice(message);
						try {
							const pending = capture.dispose();
							if (pending && pending.catch) pending.catch(() => {});
						} catch (e) { /* ignore */ }
					});
					if (gen !== voiceGenRef.current || voiceRef.current !== active) {
						try { await capture.dispose(); } catch (e) { /* ignore */ }
						return;
					}
					active.phase = "recording";
					setVoicePhase("recording");
				} catch (failure) {
					if (gen !== voiceGenRef.current) return;
					voiceRef.current = null;
					setVoicePhase("idle");
					const message = describeRecordingError(failure);
					if (message && !abort.signal.aborted) setNotice(message);
					try { await capture.dispose(); } catch (e) { /* ignore */ }
				}
			}, [binding, getSpeech]);

			const finishVoice = useCallback(async () => {
				const active = voiceRef.current;
				if (!active || active.phase !== "recording") return;
				const gen = voiceGenRef.current;
				active.phase = "transcribing";
				setVoicePhase("transcribing");
				try {
					const wave = await active.capture.stop(VOICE_MAX_SECONDS);
					if (gen !== voiceGenRef.current) return;
					const speech = getSpeech ? getSpeech() : null;
					if (!speech || typeof speech.transcribe !== "function") {
						setNotice("语音输入服务还没就绪：请确认 DSH 的「语音输入」插件已经启用。");
						return;
					}
					const result = await speech.transcribe({ audioBase64: bytesToBase64(wave) }, active.abort.signal);
					if (gen !== voiceGenRef.current) return;
					if (!result || result.ok !== true) {
						setNotice(describeSpeechError(result && result.error ? result.error : result));
						return;
					}
					const transcript = result.value && typeof result.value.text === "string" ? result.value.text.trim() : "";
					if (!transcript) {
						setNotice("没听清，再说一次试试～");
						return;
					}
					setText((cur) => {
						if (!cur) return transcript;
						const needSpace = /[A-Za-z0-9]$/.test(cur) && /^[A-Za-z0-9]/.test(transcript);
						return cur + (needSpace ? " " : "") + transcript;
					});
					setNotice(null);
				} catch (failure) {
					if (gen !== voiceGenRef.current || active.abort.signal.aborted) return;
					setNotice(failure instanceof VoiceRecordingError ? describeRecordingError(failure) : describeSpeechError(failure));
				} finally {
					if (gen === voiceGenRef.current) {
						if (voiceRef.current === active) voiceRef.current = null;
						setVoicePhase("idle");
					}
					try { await active.capture.dispose(); } catch (e) { /* ignore */ }
				}
			}, [getSpeech]);

			// Stop automatically before the service's duration limit.
			useEffect(() => {
				if (voicePhase !== "recording") return undefined;
				const timer = setTimeout(() => { finishVoice(); }, VOICE_MAX_SECONDS * 1000);
				return () => clearTimeout(timer);
			}, [voicePhase, finishVoice]);

			// Leaving the window, hiding the app or pressing Esc cancels a live recording.
			useEffect(() => {
				const onBlur = () => {
					const active = voiceRef.current;
					if (active && active.phase === "recording") cancelVoice();
				};
				const onVisibility = () => {
					if (typeof document !== "undefined" && document.hidden) {
						const active = voiceRef.current;
						if (active && active.phase === "recording") cancelVoice();
					}
				};
				const onKey = (e) => {
					if (e.key === "Escape" && voiceRef.current) {
						e.preventDefault();
						cancelVoice();
					}
				};
				window.addEventListener("blur", onBlur);
				document.addEventListener("visibilitychange", onVisibility);
				document.addEventListener("keydown", onKey);
				return () => {
					window.removeEventListener("blur", onBlur);
					document.removeEventListener("visibilitychange", onVisibility);
					document.removeEventListener("keydown", onKey);
				};
			}, [cancelVoice]);

			const submit = useCallback(async () => {
				if (sendingRef.current || voiceRef.current || !binding || !binding.session) return;
				const submittedText = text;
				const outText = submittedText.trim();
				const currentImages = images;
				const outImages = currentImages.slice();
				if (!outText && outImages.length === 0) return;
				sendingRef.current = true;
				setSending(true);
				setNotice(null);
				let submission = null;
				let activeBinding = binding;
				let recoveredRef = null;
				try {
					const encoded = await Promise.all(outImages.map(async (img) => {
						const data = await readFileAsBase64(img.file);
						const part = { type: "image", mediaType: img.mediaType, data };
						if (img.name) part.name = img.name;
						return part;
					}));
					const pendingAttachments = outImages.map((img) => ({
						type: "image",
						value: Object.assign({ previewUrl: img.previewUrl || "" }, img.name ? { name: img.name } : {})
					}));
					// Partner preference: chat messages must go out right away and never
					// sit in the queue. While a reply is running, steer it into the
					// current turn instead of waiting for the turn to finish.
					// If the bound session was deleted, resolve the chat workspace again,
					// move the binding there and send the same draft once to the new chat.
					for (let attempt = 0; attempt < 2; attempt += 1) {
						const session = activeBinding && activeBinding.session;
						if (!session) { setNotice("发送失败：当前对话暂时不能发送消息"); return; }
						let result = null;
						let thrown = null;
						try {
							submission = session.beginSubmission({ mode: "steer", text: outText, attachments: pendingAttachments });
							if (!submission || !submission.requestId) throw new Error("当前对话暂时不能发送消息");
							const content = outText ? encoded.concat([{ type: "text", text: outText }]) : encoded;
							result = await session.prompt(content, "steer", undefined, submission.requestId);
						} catch (e) {
							thrown = e;
						}
						if (result && result.ok === true) {
							setText((cur) => (cur === submittedText ? "" : cur));
							setImages((cur) => (cur === currentImages ? [] : cur));
							setNotice(null);
							if (onSent) onSent();
							return;
						}
						const message = thrown
							? (thrown && thrown.message ? thrown.message : String(thrown))
							: (result && result.error && result.error.message ? result.error.message : "消息没有发出去，请稍后再试");
						try { if (submission) submission.abandon(); } catch (e) { /* already retired */ }
						submission = null;
						const failedId = session.id || chat.id || "";
						if (attempt === 0 && isSessionMissing(message)) {
							setNotice("旧聊天已删除，正在重新绑定到当前聊天…");
							let fresh = null;
							try {
								fresh = await recoverChatBinding(failedId);
							} catch (e) {
								setNotice("发送失败：" + errorText(e));
								return;
							}
							activeBinding = fresh.binding;
							recoveredRef = fresh.ref;
							continue;
						}
						setNotice("发送失败：" + message);
						return;
					}
				} catch (e) {
					if (submission) { try { submission.abandon(); } catch (ignore) { /* already retired */ } }
					setNotice("发送失败：" + (e && e.message ? e.message : String(e)));
				} finally {
					try { if (recoveredRef && typeof recoveredRef.release === "function") recoveredRef.release(); } catch (ignore) { /* already released */ }
					sendingRef.current = false;
					setSending(false);
				}
			}, [binding, text, images, onSent]);

			const onKeyDown = useCallback((e) => {
				const composing = (e.nativeEvent && e.nativeEvent.isComposing) || e.isComposing || e.keyCode === 229;
				if (e.key === "Enter" && !e.shiftKey && !composing) {
					e.preventDefault();
					submit();
				}
			}, [submit]);

			const onPaste = useCallback((e) => {
				const dt = e.clipboardData;
				if (!dt || !dt.files || dt.files.length === 0) return;
				// Plain-text pastes keep their default behaviour.
				if (dt.getData && dt.getData("text/plain")) return;
				const imageFiles = Array.from(dt.files).filter((f) => f && normalizeImageType(f));
				if (imageFiles.length === 0) return;
				e.preventDefault();
				addFiles(imageFiles);
			}, [addFiles]);

			const voiceActive = voicePhase !== "idle";
			const canSend = !!binding && !sending && !voiceActive && (text.trim().length > 0 || images.length > 0);
			const placeholder = binding ? ("给 " + assistantName() + " 发消息...") : "打开一段对话后就能发消息...";
			const sendTitle = running ? "发送（当前回复结束后排队发出）" : "发送";
			const micDisabled = !binding || sending || voicePhase === "transcribing";
			const micTitle = voicePhase === "recording"
				? "停止录音并识别（Esc 取消）"
				: voicePhase === "requesting"
					? "正在连接麦克风…点一下取消"
					: voicePhase === "transcribing"
						? "正在识别语音…"
						: "语音输入（点一下开始说话，再点一下结束）";
			const micLabel = voicePhase === "recording"
				? "停止录音并识别"
				: voicePhase === "requesting"
					? "取消语音输入"
					: voicePhase === "transcribing"
						? "正在识别语音"
						: "开始语音输入";
			const onMicClick = () => {
				if (voicePhase === "recording") finishVoice();
				else if (voicePhase === "requesting") cancelVoice();
				else if (voicePhase === "idle") startVoice();
			};

			return h("div", { style: { flex: "none", background: C.bg, padding: "8px 24px 18px", boxSizing: "border-box" } },
				h("div", { style: { width: "100%", maxWidth: 860, margin: "0 auto", boxSizing: "border-box" } },
					notice
						? h("div", {
							role: "alert",
							style: { fontSize: 12.5, lineHeight: 1.6, color: "var(--dsw-alias-state-error-primary, #ff8a8a)", padding: "0 8px 7px", wordBreak: "break-word" }
						}, notice)
						: null,
					h("div", {
						className: "dsv-composer",
						style: {
							width: "100%", boxSizing: "border-box",
							background: C.layer1, border: "1px solid " + C.border2,
							borderRadius: 22, padding: "12px 12px 10px 12px",
							boxShadow: "0 6px 24px rgba(0,0,0,.24)"
						}
					},
						images.length > 0
							? h("div", { style: { display: "flex", flexWrap: "wrap", gap: 10, padding: "0 2px 10px 2px" } },
								images.map((img) => h("div", { key: img.id, style: { position: "relative", width: 58, height: 58, flex: "none" } },
									h("div", {
										title: img.name,
										style: {
											width: "100%", height: "100%", borderRadius: 12, overflow: "hidden",
											background: C.layer2, border: "1px solid " + C.border2,
											display: "flex", alignItems: "center", justifyContent: "center",
											color: C.tertiary, boxSizing: "border-box"
										}
									},
										img.previewUrl
											? h("img", { src: img.previewUrl, alt: img.name, draggable: false, style: { width: "100%", height: "100%", objectFit: "cover", display: "block" } })
											: h(ImageIcon, { size: 22 })
									),
									h("button", {
										type: "button",
										className: "dsv-remove",
										onClick: () => removeImage(img.id),
										title: "移除图片",
										"aria-label": "移除图片 " + img.name,
										style: {
											position: "absolute", top: -6, right: -6, width: 20, height: 20, padding: 0,
											borderRadius: "50%", border: "1px solid " + C.border2,
											background: "rgba(0,0,0,.7)", color: "#fff",
											display: "flex", alignItems: "center", justifyContent: "center"
										}
									}, h(CloseIcon, { size: 10 }))
								))
							)
							: null,
						voiceActive
							? h("div", {
								className: "dsv-voice-status",
								role: "status",
								"aria-live": "polite",
								style: { display: "flex", alignItems: "center", gap: 8, padding: "0 4px 9px 4px", minHeight: 20, fontSize: 12.5, color: C.secondary }
							},
								voicePhase === "recording"
									? h("span", { className: "dsv-voice-dot" })
									: h("span", { style: { display: "inline-flex", color: C.tertiary, flex: "none" } }, h(SpinnerIcon, { size: 13 })),
								h("span", { style: { flex: 1, minWidth: 0 } },
									voicePhase === "requesting"
										? "正在连接麦克风…"
										: voicePhase === "recording"
											? "正在听…说完点一下红色方块停止"
											: "正在识别语音…"
								),
								h("button", {
									type: "button",
									className: "dsv-voice-cancel",
									onClick: cancelVoice,
									title: "取消语音输入（Esc）",
									"aria-label": "取消语音输入"
								}, "取消")
							)
							: null,
						h("div", { style: { display: "flex", alignItems: "flex-end", gap: 8 } },
							h("input", {
								ref: fileRef, type: "file", accept: IMAGE_MEDIA_TYPES.join(","), multiple: true,
								style: { display: "none" }, tabIndex: -1,
								onChange: (e) => {
									addFiles(e.target.files);
									e.target.value = "";
								}
							}),
							h("button", {
								type: "button",
								className: "dsv-iconbtn",
								disabled: sending || voiceActive,
								title: "添加图片（也可以直接粘贴截图）",
								"aria-label": "添加图片",
								onClick: () => { if (!sendingRef.current && !voiceRef.current && fileRef.current) fileRef.current.click(); },
								style: {
									flex: "none", width: 34, height: 34, padding: 0, borderRadius: 10,
									border: "none", background: "transparent", color: C.secondary,
									display: "flex", alignItems: "center", justifyContent: "center"
								}
							}, h(ImageIcon, { size: 19 })),
							h("textarea", {
								ref: textareaRef,
								rows: 1,
								value: text,
								onChange: (e) => {
									setText(e.target.value);
									if (notice) setNotice(null);
								},
								onKeyDown,
								onPaste,
								placeholder,
								"aria-label": "给" + assistantName() + "发消息",
								spellCheck: true,
								style: {
									flex: 1, minWidth: 0, resize: "none", border: "none", outline: "none",
									background: "transparent", color: C.primary,
									fontSize: 14.5, lineHeight: 1.65, fontFamily: "inherit",
									padding: "6px 2px", minHeight: 34, maxHeight: 180, height: 34,
									boxSizing: "border-box", overflowY: "hidden", display: "block"
								}
							}),
							h("button", {
								type: "button",
								className: "dsv-iconbtn dsv-micbtn" + (voicePhase === "recording" ? " is-recording" : ""),
								"data-voice-phase": voicePhase,
								disabled: micDisabled,
								onClick: onMicClick,
								title: micTitle,
								"aria-label": micLabel,
								style: {
									flex: "none", width: 34, height: 34, padding: 0, borderRadius: 10,
									border: "none", background: "transparent", color: voicePhase === "recording" ? "#ff7b7b" : C.secondary,
									display: "flex", alignItems: "center", justifyContent: "center"
								}
							},
								voicePhase === "recording"
									? h(StopIcon, { size: 15 })
									: voicePhase === "requesting" || voicePhase === "transcribing"
										? h(SpinnerIcon, { size: 16 })
										: h(MicIcon, { size: 19 })
							),
							h("button", {
								type: "button",
								className: "dsv-sendbtn",
								disabled: !canSend,
								onClick: submit,
								title: sendTitle,
								"aria-label": sendTitle,
								style: {
									flex: "none", width: 34, height: 34, padding: 0, borderRadius: "50%",
									border: "none", display: "flex", alignItems: "center", justifyContent: "center",
									color: canSend ? "#fff" : C.tertiary,
									background: canSend
										? "var(--dsw-alias-state-business-primary, #5b8cff)"
										: C.layer2
								}
							}, sending ? h(SpinnerIcon, { size: 16 }) : h(ArrowUpIcon, { size: 17 }))
						)
					)
				)
			);
		}
		//#endregion

		function DialoguePanel() {
			// Replaced below inside apply(); kept here only as a named marker.
			return null;
		}

		//#region plugin entry
		/** Services required by the browser half. */
		const inject = ["slots", "sessions", "layout", "remote", "workspaces"];

		function apply(ctx) {
			const sessions = ctx.sessions;
			const list = sessions.list;
			// DSH's own speech-to-text remote (the official voice-input plugin
			// uses the same endpoint: active provider, local SenseVoice by default).
			const getSpeech = () => {
				try {
					let speech = null;
					if (typeof ctx.get === "function") {
						try { speech = ctx.get("remote.speech"); } catch (e) { speech = null; }
					}
					if (!speech && ctx.remote) {
						try { speech = ctx.remote.speech; } catch (e) { speech = null; }
					}
					return speech && typeof speech.transcribe === "function" ? speech : null;
				} catch (e) {
					return null;
				}
			};

// ---- chat conversation binding (generic, configurable) ----
// No personal workspace, directory, port or account is baked in. The panel
// binds to a usable DSH conversation: the one currently active in DSH first,
// then the remembered one, then the most recently updated visible one across
// usable workspaces. Voice/pet pinning is opt-in through a configured host.
const CHAT_KEY = "dsh.companion-suite.chatSessionId";
const SESSION_ID_RE = /^[A-Za-z0-9:_.-]{1,512}$/;
const workspaces = ctx.workspaces;
let chat = { id: null, phase: "idle", error: null };
let chatStarting = false;
const chatListeners = new Set();

function emitChat() {
	for (const listener of Array.from(chatListeners)) {
		try { listener(); } catch (e) { /* listener errors must not break the panel */ }
	}
}
function setChat(next) {
	if (chat.id === next.id && chat.phase === next.phase && chat.error === next.error) return;
	chat = next;
	emitChat();
}
function subscribeChat(listener) {
	chatListeners.add(listener);
	return () => { chatListeners.delete(listener); };
}
function getChat() { return chat; }

function readStoredChatId() {
	try {
		const id = window.localStorage.getItem(CHAT_KEY) || "";
		return SESSION_ID_RE.test(id) ? id : "";
	} catch (e) { return ""; }
}
function storeChatId(id) {
	try { window.localStorage.setItem(CHAT_KEY, id); } catch (e) { /* quota or private mode */ }
}
function clearStoredChatId() {
	try { window.localStorage.removeItem(CHAT_KEY); } catch (e) { /* ignore */ }
}
function errorText(e) { return e && e.message ? e.message : String(e); }

// Local pet/voice host. Any compatible host exposing GET/POST /chat-pin can
// be configured in localStorage as dsh.companion-suite.petBase; without an
// explicit override, fall back to the companion-suite local bridge.
function getPetBase() {
	try {
		const fallback = "http://127.0.0.1:17897";
		const configured = String(window.localStorage.getItem("dsh.companion-suite.petBase") || "").trim().replace(/\/+$/, "");
		return configured || fallback;
	} catch (e) { return ""; }
}
function pinPetChat(sessionId) {
	const base = getPetBase();
	if (!sessionId || !base) return;
	try {
		fetch(base + "/chat-pin", {
			method: "POST", mode: "no-cors", cache: "no-store", keepalive: true,
			body: JSON.stringify({ sessionId })
		}).catch(() => {});
	} catch (e) { /* optional pet host unavailable */ }
}
async function readPetChatPin() {
	const base = getPetBase();
	if (!base) return null;
	try {
		const response = await fetch(base + "/chat-pin", { cache: "no-store" });
		if (!response.ok) return null;
		const body = await response.json();
		const id = body && typeof body.sessionId === "string" ? body.sessionId : "";
		return SESSION_ID_RE.test(id) ? id : "";
	} catch (e) { return null; }
}
function normPath(p) {
	return String(p || "").replace(/\//g, "\\").replace(/\\+$/, "").toLowerCase();
}
// Optional workspace preference in localStorage dsh.companion-suite.chatWorkspace:
// JSON {"title":"...","path":"..."} or a plain title/path string. Empty = any.
function getWorkspacePref() {
	try {
		const raw = String(window.localStorage.getItem("dsh.companion-suite.chatWorkspace") || "").trim();
		if (!raw) return { title: "聊天记录", path: "", raw: "" };
		try {
			const parsed = JSON.parse(raw);
			if (parsed && typeof parsed === "object") {
				const title = typeof parsed.title === "string" ? parsed.title.trim() : "";
				const p = typeof parsed.path === "string" ? parsed.path.trim() : "";
				return title || p ? { title, path: p, raw: "" } : null;
			}
			if (typeof parsed === "string" && parsed.trim()) return { title: "", path: "", raw: parsed.trim() };
			return null;
		} catch (e) { return { title: "", path: "", raw }; }
	} catch (e) { return null; }
}
function allWorkspaces() {
	try {
		const snap = workspaces && workspaces.list && typeof workspaces.list.getSnapshot === "function" ? workspaces.list.getSnapshot() : null;
		return snap && Array.isArray(snap.items) ? snap.items.filter(Boolean) : [];
	} catch (e) { return []; }
}
function matchesWorkspace(w, pref) {
	if (!w || !pref) return false;
	if (pref.title && w.title === pref.title) return true;
	if (pref.path && normPath(w.path) === normPath(pref.path)) return true;
	if (pref.raw && (w.title === pref.raw || normPath(w.path) === normPath(pref.raw))) return true;
	return false;
}
function scopedWorkspaces() {
	const all = allWorkspaces();
	const pref = getWorkspacePref();
	return pref ? all.filter((w) => matchesWorkspace(w, pref)) : all;
}
function archivedSessionSet() {
	try {
		const snap = workspaces && workspaces.list && typeof workspaces.list.getSnapshot === "function" ? workspaces.list.getSnapshot() : null;
		return new Set(snap && Array.isArray(snap.archivedSessionIds) ? snap.archivedSessionIds : []);
	} catch (e) { return new Set(); }
}
function selectableRow(row, id, archived) {
	if (!row) return false;
	if (archived.has(id) || row.deleted === true || row.archived === true || row.hidden === true) return false;
	// Never adopt a hidden side session, a subagent, or a child session as the chat.
	if (row.origin === "side" || row.origin === "subagent" || row.parentSessionId) return false;
	return true;
}
async function isChatSessionAlive(id) {
	if (!SESSION_ID_RE.test(String(id || ""))) return false;
	try {
		const pref = getWorkspacePref();
		const all = allWorkspaces();
		const scoped = pref ? all.filter((w) => matchesWorkspace(w, pref)) : all;
		if (pref && all.length > 0 && scoped.length === 0) return false;
		if (all.length > 0) {
			if (archivedSessionSet().has(id)) return false;
			const listed = scoped.some((w) => Array.isArray(w.sessionIds) && w.sessionIds.includes(id));
			if (!listed) return false;
		}
		const snap = (() => { try { return list.getSnapshot() || {}; } catch (e) { return {}; } })();
		const row = snap.byId ? snap.byId[id] : null;
		if (row && !selectableRow(row, id, archivedSessionSet())) return false;
	} catch (e) { /* fall through to the session service check */ }
	let ref = null;
	try {
		if (typeof sessions.retain !== "function") return true;
		ref = sessions.retain(id, { source: NAME });
		if (ref && ref.ready && typeof ref.ready.then === "function") await ref.ready;
		return true;
	} catch (e) {
		return false;
	} finally {
		try { if (ref && typeof ref.release === "function") ref.release(); } catch (e) { /* already released */ }
	}
}
function collectChatCandidates(skipId) {
	let rows = {};
	try { rows = (list.getSnapshot() || {}).byId || {}; } catch (e) { rows = {}; }
	const archived = archivedSessionSet();
	const seen = new Set();
	const out = [];
	for (const ws of scopedWorkspaces()) {
		for (const id of (Array.isArray(ws.sessionIds) ? ws.sessionIds : [])) {
			if (seen.has(id) || (skipId && id === skipId) || !SESSION_ID_RE.test(id)) continue;
			seen.add(id);
			const row = rows[id];
			if (!selectableRow(row, id, archived)) continue;
			out.push({ id, updatedAt: Number(row.updatedAt || row.createdAt) || 0 });
		}
	}
	out.sort((a, b) => b.updatedAt - a.updatedAt);
	return out;
}
// Prefer the conversation currently active in DSH, then the remembered one,
// then the most recently updated visible conversation in usable workspaces.
async function pickExistingChat(skipId) {
	const activeId = active && active.id;
	if (activeId && activeId !== skipId && await isChatSessionAlive(activeId)) return activeId;
	const stored = readStoredChatId();
	if (stored && stored !== skipId && await isChatSessionAlive(stored)) return stored;
	for (let attempt = 0; attempt < 12; attempt += 1) {
		const candidates = collectChatCandidates(skipId);
		for (const candidate of candidates.slice(0, 12)) {
			if (await isChatSessionAlive(candidate.id)) return candidate.id;
		}
		// Unknown rows may simply not have arrived in the list snapshot yet.
		let pending = false;
		let rows = {};
		try { rows = (list.getSnapshot() || {}).byId || {}; } catch (e) { rows = {}; }
		for (const ws of scopedWorkspaces()) {
			for (const id of (Array.isArray(ws.sessionIds) ? ws.sessionIds : [])) {
				if ((!skipId || id !== skipId) && SESSION_ID_RE.test(id) && !rows[id]) { pending = true; break; }
			}
			if (pending) break;
		}
		if (!pending) return "";
		await new Promise((resolve) => setTimeout(resolve, 100));
	}
	return "";
}
async function resolveChatTarget(skipId) {
	const pref = getWorkspacePref();
	let all = [];
	for (let i = 0; i < 20; i += 1) {
		all = allWorkspaces();
		if (all.length > 0) break;
		// A live active/stored session can still be used without a workspace snapshot.
		if (i === 2) break;
		await new Promise((resolve) => setTimeout(resolve, 100));
	}
	if (pref && all.length > 0 && !all.some((w) => matchesWorkspace(w, pref))) {
		throw new Error("配置的聊天工作区不存在或不可见（dsh.companion-suite.chatWorkspace）。");
	}
	let id = await pickExistingChat(skipId);
	if (id) return id;
	if (typeof sessions.create !== "function") throw new Error("找不到可用的 DSH 聊天会话，而且当前 DSH 不支持新建会话。");
	if (pref && all.length === 0) {
		// Wait a little longer for the workspace list before declaring the configured one missing.
		for (let i = 0; i < 30 && all.length === 0; i += 1) { await new Promise((resolve) => setTimeout(resolve, 100)); all = allWorkspaces(); }
		if (all.length > 0 && !all.some((w) => matchesWorkspace(w, pref))) throw new Error("配置的聊天工作区不存在或不可见（dsh.companion-suite.chatWorkspace）。");
	}
	const wsList = pref ? all.filter((w) => matchesWorkspace(w, pref)) : all;
	const ws = wsList[0];
	if (!ws || !ws.workspaceId) throw new Error(pref ? "配置的聊天工作区不可用，无法新建会话。" : "当前 DSH 没有可用工作区，无法新建聊天会话。");
	id = await sessions.create({ workspaceId: ws.workspaceId });
	if (typeof id !== "string" || !SESSION_ID_RE.test(id)) throw new Error("建立聊天会话时没有拿到有效的会话编号。");
	return id;
}
let chatChecking = false;
let chatCheckTimer = null;
let lastChatCheckAt = 0;
async function ensureChatBinding() {
	if (chatStarting) return;
	if (chat.phase !== "ready" || !chat.id) {
		if (chat.phase === "idle") startChat();
		else if (chat.phase === "error" && Date.now() - lastChatCheckAt >= 1500) { lastChatCheckAt = Date.now(); startChat(); }
		return;
	}
	if (chatChecking) return;
	if (Date.now() - lastChatCheckAt < 1200) return;
	lastChatCheckAt = Date.now();
	chatChecking = true;
	const id = chat.id;
	let alive = false;
	let activeAlive = false;
	const activeId = active && active.id;
	try {
		alive = await isChatSessionAlive(id);
		if (alive && activeId && activeId !== id && SESSION_ID_RE.test(activeId)) activeAlive = await isChatSessionAlive(activeId);
	} finally { chatChecking = false; }
	if (!alive) {
		if (chat.phase === "ready" && chat.id === id && !chatStarting) {
			clearStoredChatId();
			setChat({ id: null, phase: "idle", error: null });
			startChat(true);
		}
		return;
	}
	// Follow a newly active usable DSH conversation while the panel stays open.
	if (activeAlive && chat.phase === "ready" && chat.id === id && !chatStarting) {
		clearStoredChatId();
		storeChatId(activeId);
		setChat({ id: activeId, phase: "ready", error: null });
		pinPetChat(activeId);
		return;
	}
	const pinned = await readPetChatPin();
	if (chat.phase === "ready" && chat.id === id && pinned !== null && pinned !== id) pinPetChat(id);
}
function scheduleChatBindingCheck(delay = 200) {
	if (chatCheckTimer) return;
	chatCheckTimer = setTimeout(() => {
		chatCheckTimer = null;
		void ensureChatBinding();
	}, delay);
}
function startChat() {
	if (chatStarting || chat.phase === "ready") return;
	chatStarting = true;
	setChat({ id: null, phase: "loading", error: null });
	(async () => {
		try {
			const id = await resolveChatTarget("");
			storeChatId(id);
			setChat({ id, phase: "ready", error: null });
			pinPetChat(id);
		} catch (e) {
			setChat({ id: null, phase: "error", error: errorText(e) });
		} finally {
			chatStarting = false;
		}
	})();
}
function rebuildChat() {
	if (chatStarting) return;
	clearStoredChatId();
	if (chat.phase !== "idle") setChat({ id: null, phase: "idle", error: null });
	startChat(true);
}
function isSessionMissing(message) {
	const text = String(message || "");
	return /session[\s/_-]*not[\s_-]*found/i.test(text) || /会话[^]*?(不存在|找不到)/.test(text);
}
let chatRecovering = null;
// After a send failed because the old chat no longer exists, resolve another
// usable DSH conversation (never the failed id), move the binding and pin,
// and return the fresh session so the caller can retry the same draft once.
async function recoverChatBinding(failedId) {
	if (chatRecovering) return chatRecovering;
	chatRecovering = (async () => {
		let id;
		try { id = await resolveChatTarget(failedId); }
		catch (e) {
			if (chat.phase === "ready" && chat.id === failedId) setChat({ id: null, phase: "error", error: errorText(e) });
			throw e;
		}
		clearStoredChatId();
		storeChatId(id);
		setChat({ id, phase: "ready", error: null });
		pinPetChat(id);
		let ref = null;
		try {
			ref = sessions.retain(id, { source: NAME });
			let binding = ref && ref.binding && ref.binding.eventSource ? ref.binding : null;
			if (ref && ref.ready && typeof ref.ready.then === "function") {
				try { binding = (await ref.ready) || binding; } catch (e) { /* handled below */ }
			}
			if (!binding || !binding.session) throw new Error("新的聊天会话还没有准备好，请再发送一次。");
			return { id, binding, ref };
		} catch (e) {
			try { if (ref && typeof ref.release === "function") ref.release(); } catch (ignore) { /* ignore */ }
			throw e;
		}
	})();
	try { return await chatRecovering; } finally { chatRecovering = null; }
}

			// ---- active conversation tracking ----
			// Our panel is a global main panel: while it is open the regular
			// conversation view may no longer hold its mainView retention, so we
			// remember the last conversation that was on screen.
			let active = { id: null, title: "", running: false };
			const activeListeners = new Set();

			function emitActive() {
				for (const listener of Array.from(activeListeners)) {
					try { listener(); } catch (e) { /* listener errors must not break tracking */ }
				}
			}

			function pickActive() {
				let snap = {};
				try { snap = list.getSnapshot() || {}; } catch (e) { snap = {}; }
				const byId = snap.byId || {};
				const rows = Object.keys(byId).map((k) => byId[k]).filter(Boolean);
				let candidate = null;
				const retained = rows.filter((r) => r.retainedBy && r.retainedBy.mainView > 0);
				// Prefer a top-level conversation over a subagent/side session.
				for (const r of retained) {
					if (!r.parentSessionId) { candidate = r.id; break; }
				}
				if (!candidate && retained.length > 0) candidate = retained[0].id;
				if (!candidate) {
					try {
						const uiSession = ctx.get("uiSession");
						const cur = uiSession && uiSession.adapter && uiSession.adapter.current && uiSession.adapter.current.getSnapshot
							? uiSession.adapter.current.getSnapshot()
							: null;
						if (cur && cur.key && byId[cur.key]) candidate = cur.key;
					} catch (e) { /* optional service */ }
				}
				if (!candidate && active.id && byId[active.id]) candidate = active.id;
				if (candidate && !byId[candidate]) candidate = null;
				const row = candidate ? byId[candidate] : null;
				const next = {
					id: candidate || null,
					title: row && typeof row.title === "string" ? row.title : "",
					running: !!(row && row.running)
				};
				if (next.id !== active.id || next.title !== active.title || next.running !== active.running) {
					active = next;
					emitActive();
				}
			}

			ctx.effect(() => {
				let offList = noopSubscribe;
				let offCurrent = noopSubscribe;
				let offWorkspaces = noopSubscribe;
				try { offList = list.subscribe(() => { pickActive(); scheduleChatBindingCheck(); }) || noopSubscribe; } catch (e) { /* stay on polling fallbacks */ }
				try {
					if (workspaces && workspaces.list && typeof workspaces.list.subscribe === "function") {
						offWorkspaces = workspaces.list.subscribe(() => scheduleChatBindingCheck()) || noopSubscribe;
					}
				} catch (e) { /* optional service */ }
				try {
					const uiSession = ctx.get("uiSession");
					const current = uiSession && uiSession.adapter && uiSession.adapter.current;
					if (current && typeof current.subscribe === "function") offCurrent = current.subscribe(pickActive) || noopSubscribe;
				} catch (e) { /* optional service */ }
				pickActive();
				scheduleChatBindingCheck();
				return () => {
					try { offList(); } catch (e) { /* ignore */ }
					try { offWorkspaces(); } catch (e) { /* ignore */ }
					try { offCurrent(); } catch (e) { /* ignore */ }
				};
			}, NAME + ": active conversation and chat binding");

			function subscribeActive(listener) {
				activeListeners.add(listener);
				return () => { activeListeners.delete(listener); };
			}
			function getActive() { return active; }

			// ---- the panel component (closes over the services above) ----
			function Panel() {
				const chatSnap = useSyncExternalStore(subscribeChat, getChat, getChat);
				const chatId = chatSnap.phase === "ready" ? chatSnap.id : null;
				const [binding, setBinding] = useState(null);
				const [error, setError] = useState(null);
				const [showJump, setShowJump] = useState(false);
				const scrollRef = useRef(null);
				const stickRef = useRef(true);

				useEffect(() => {
					startChat();
					void ensureChatBinding();
					// Closing the bound chat may not emit a list change promptly. Poll
					// while the panel is open so a dead pin is replaced by a live chat.
					const timer = setInterval(() => { void ensureChatBinding(); }, 1500);
					return () => clearInterval(timer);
				}, []);

				useEffect(() => {
					if (chatId) pinPetChat(chatId);
				}, [chatId]);

				useEffect(() => {
					setBinding(null);
					setError(null);
					setShowJump(false);
					stickRef.current = true;
					if (!chatId) return undefined;
					let alive = true;
					let ref = null;
					try {
						ref = sessions.retain(chatId, { source: NAME });
						if (alive && ref && ref.binding && ref.binding.eventSource) setBinding(ref.binding);
					} catch (e) {
						if (alive) setError(e && e.message ? e.message : String(e));
						return undefined;
					}
					if (ref && ref.ready && typeof ref.ready.then === "function") {
						ref.ready.then((b) => {
							if (alive && b && b.eventSource) setBinding(b);
						}, (e) => {
							if (alive) setError(e && e.message ? e.message : String(e));
						});
					}
					return () => {
						alive = false;
						try { if (ref && typeof ref.release === "function") ref.release(); } catch (e) { /* already released */ }
					};
				}, [chatId]);

				const subscribeEvents = useCallback((listener) => {
					if (!binding || !binding.eventSource) return () => {};
					return binding.eventSource.subscribe(listener) || (() => {});
				}, [binding]);
				const getEvents = useCallback(() => {
					if (!binding || !binding.eventSource) return EMPTY_EVENTS;
					try { return binding.eventSource.getSnapshot() || EMPTY_EVENTS; } catch (e) { return EMPTY_EVENTS; }
				}, [binding]);
				const eventSnap = useSyncExternalStore(subscribeEvents, getEvents, getEvents);
				const entries = eventSnap && eventSnap.entries ? eventSnap.entries : EMPTY_EVENTS.entries;

				const subscribeSession = useCallback((listener) => {
					const session = binding && binding.session;
					if (!session || typeof session.subscribe !== "function") return () => {};
					const off = session.subscribe(listener);
					return typeof off === "function" ? off : () => {};
				}, [binding]);
				const getSession = useCallback(() => {
					const session = binding && binding.session;
					if (!session || typeof session.getSnapshot !== "function") return EMPTY_SESSION;
					try { return session.getSnapshot() || EMPTY_SESSION; } catch (e) { return EMPTY_SESSION; }
				}, [binding]);
				const sessionSnap = useSyncExternalStore(subscribeSession, getSession, getSession);

				const messages = useMemo(() => collectMessages(entries), [entries]);
				const eventTitle = useMemo(() => collectTitle(entries), [entries]);
				let rowTitle = "";
				try {
					const row = chatId ? list.getSnapshot().byId[chatId] : null;
					if (row && typeof row.title === "string") rowTitle = row.title;
				} catch (e) { /* title is optional */ }
				const title = eventTitle || rowTitle || "我们的聊天";
				const running = !!sessionSnap.running;
				const pendingSubmissions = Array.isArray(sessionSnap.pendingSubmissions) ? sessionSnap.pendingSubmissions : EMPTY_SESSION.pendingSubmissions;
				const queuedRows = useMemo(() => collectInboxRows(entries), [entries]);
				// Optimistic echoes still in flight. Once the server's own user/message
				// event has landed for the same text, the real bubble replaces the echo.
				const pendingRows = useMemo(() => {
					const queuedIds = new Set(queuedRows.map((r) => r.requestId).filter(Boolean));
					for (const r of queuedRows) if (r.msgId) queuedIds.add(r.msgId);
					const transcriptIds = new Set();
					for (const m of messages) {
						if (m.role !== "user") continue;
						if (m.rpcId) transcriptIds.add(m.rpcId);
						if (m.msgId) transcriptIds.add(m.msgId);
					}
					return pendingSubmissions.filter((p) => {
						if (!p) return false;
						const pRequestId = typeof p.requestId === "string" ? p.requestId : "";
						if (pRequestId && (queuedIds.has(pRequestId) || transcriptIds.has(pRequestId))) return false;
						if (p.placement !== "transcript") return true;
						const pText = typeof p.text === "string" ? p.text.trim() : "";
						const pImages = (Array.isArray(p.attachments) ? p.attachments : []).filter((a) => a && a.type === "image").length;
						const pFiles = (Array.isArray(p.attachments) ? p.attachments : []).filter((a) => a && a.type === "file").length;
						const tailStart = Math.max(0, messages.length - 3);
						for (let i = messages.length - 1; i >= tailStart; i -= 1) {
							const m = messages[i];
							if (m.role !== "user" || m.text !== pText || m.images !== pImages || m.files !== pFiles) continue;
							if (typeof p.time === "number" && typeof m.time === "number" && m.time >= p.time - 1500) return false;
						}
						return true;
					});
				}, [pendingSubmissions, messages, queuedRows]);
				// Server-confirmed queued messages. Hide a queue row as soon as its
				// user/message transcript event lands, so it never doubles up.
				const visibleQueuedRows = useMemo(() => {
					const transcriptIds = new Set();
					for (const m of messages) {
						if (m.role !== "user") continue;
						if (m.rpcId) transcriptIds.add(m.rpcId);
						if (m.msgId) transcriptIds.add(m.msgId);
					}
					return queuedRows.filter((r) => {
						if (transcriptIds.has(r.requestId)) return false;
						if (r.msgId && transcriptIds.has(r.msgId)) return false;
						const tailStart = Math.max(0, messages.length - 4);
						for (let i = messages.length - 1; i >= tailStart; i -= 1) {
							const m = messages[i];
							if (m.role !== "user" || m.text !== r.text || m.images !== r.images || m.files !== r.files) continue;
							if (typeof r.time === "number" && typeof m.time === "number" && m.time >= r.time - 1500) return false;
						}
						return true;
					});
				}, [queuedRows, messages]);
				const waitingRows = useMemo(() => visibleQueuedRows.concat(pendingRows), [visibleQueuedRows, pendingRows]);
				const showTyping = running || pendingRows.some((p) => p.placement !== "queued");

				useEffect(() => {
					const el = scrollRef.current;
					if (el) el.scrollTop = el.scrollHeight;
				}, [binding]);

				useEffect(() => {
					const el = scrollRef.current;
					if (el && stickRef.current) {
						el.scrollTop = el.scrollHeight;
						setShowJump(false);
					}
				}, [messages.length, running, waitingRows.length, visibleQueuedRows.length]);

				const onScroll = useCallback(() => {
					const el = scrollRef.current;
					if (!el) return;
					const dist = el.scrollHeight - el.scrollTop - el.clientHeight;
					stickRef.current = dist < 72;
					setShowJump(dist > 180);
				}, []);

				const jumpToLatest = useCallback(() => {
					stickRef.current = true;
					setShowJump(false);
					const el = scrollRef.current;
					if (el && typeof el.scrollTo === "function") el.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
					else if (el) el.scrollTop = el.scrollHeight;
				}, []);

				const backToConversation = useCallback(() => {
					try { ctx.layout.selectPanel(null); } catch (e) { /* layout unavailable */ }
				}, []);

				const onSent = useCallback(() => {
					stickRef.current = true;
					setShowJump(false);
				}, []);

				const live = !!binding && !error;
				const retryButton = h("button", {
					type: "button",
					className: "dsv-btn",
					onClick: rebuildChat,
					style: {
						marginTop: 10, padding: "7px 16px", borderRadius: 9, cursor: "pointer",
						fontSize: 12.5, fontWeight: 550, lineHeight: 1.4,
						color: C.primary, background: C.layer1, border: "1px solid " + C.border2,
						fontFamily: "inherit"
					}
				}, "重新建立聊天");

				let body;
				if (chatSnap.phase === "error") {
					body = h(EmptyState, {
						icon: h(ChatIcon, { size: 24 }),
						title: "聊天会话暂时建不起来",
						hint: chatSnap.error || "未知错误",
						action: retryButton
					});
				} else if (!chatId) {
					body = h(EmptyState, {
						icon: h(ChatIcon, { size: 24 }),
						title: "正在准备聊天会话…",
						hint: "马上就好。"
					});
				} else if (error) {
					body = h(EmptyState, {
						icon: h(ChatIcon, { size: 24 }),
						title: "这段聊天暂时打不开",
						hint: error,
						action: retryButton
					});
				} else if (!binding) {
					body = h(EmptyState, {
						icon: h(ChatIcon, { size: 24 }),
						title: "正在读取对话…",
						hint: "马上就好。"
					});
				} else if (messages.length === 0 && waitingRows.length === 0) {
					body = h(EmptyState, {
						icon: h(ChatIcon, { size: 24 }),
						title: "这段对话还没有内容",
						hint: "在下面输入框里给我发第一条消息吧。在这里，你说的每句话、我的每条回复，都会按时间收进来。"
					});
				} else {
					body = h("div", { ref: scrollRef, className: "dsv-scroll", onScroll, style: { flex: 1, minHeight: 0, overflowY: "auto", padding: "22px 24px 36px" } },
						h("div", { style: { width: "100%", maxWidth: 860, margin: "0 auto", display: "flex", flexDirection: "column", gap: 22 } },
							messages.map((m) => h(MessageRow, { key: m.id, msg: m })),
							waitingRows.map((p) => h(PendingRow, { key: "pending:" + String(p.requestId), sub: p })),
							showTyping ? h(TypingRow, { key: "typing" }) : null
						)
					);
				}

				return h("div", {
					style: {
						position: "relative", display: "flex", flexDirection: "column",
						height: "100%", minHeight: 0, width: "100%",
						background: C.bg, color: C.primary,
						fontFamily: "var(--dsw-font-family, -apple-system, BlinkMacSystemFont, \"Segoe UI\", \"Microsoft YaHei UI\", \"Microsoft YaHei\", sans-serif)"
					}
				},
					h("style", null, CSS),
					h("header", {
						style: {
							flex: "none", display: "flex", alignItems: "center", gap: 12,
							padding: "14px 24px", borderBottom: "1px solid " + C.border1,
							background: C.bg
						}
					},
						h("div", {
							style: {
								flex: "none", width: 34, height: 34, borderRadius: 10,
								display: "flex", alignItems: "center", justifyContent: "center",
								color: "#dbe6ff",
								background: "linear-gradient(135deg, rgba(79,124,255,.9), rgba(123,92,255,.9))",
								boxShadow: "0 2px 10px rgba(79,124,255,.25)"
							}
						}, h(ChatIcon, { size: 18 })),
						h("div", { style: { minWidth: 0, flex: "0 1 auto" } },
							h("div", { style: { fontSize: 15.5, fontWeight: 650, lineHeight: 1.35, color: C.primary } }, "对话"),
							h("div", {
								title,
								style: {
									fontSize: 12, lineHeight: 1.5, color: C.tertiary,
									overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", maxWidth: "min(46vw, 520px)"
								}
							}, title)
						),
						h("div", { style: { marginLeft: "auto", display: "flex", alignItems: "center", gap: 10, flex: "none" } },
							h("div", {
								style: {
									display: "inline-flex", alignItems: "center", gap: 6,
									fontSize: 12, color: C.secondary, padding: "4px 10px",
									borderRadius: 999, background: C.layer1, border: "1px solid " + C.border1,
									whiteSpace: "nowrap"
								}
							},
								h("span", {
									style: {
										width: 6, height: 6, borderRadius: "50%",
										background: live ? C.green : C.tertiary,
										boxShadow: live ? "0 0 0 3px rgba(63,207,142,.15)" : "none"
									}
								}),
								running ? "正在回复…" : "实时同步"
							),
							h("button", {
								type: "button",
								className: "dsv-btn",
								onClick: backToConversation,
								title: "回到普通对话",
								style: {
									display: "inline-flex", alignItems: "center", gap: 6,
									padding: "6px 12px", borderRadius: 9, cursor: "pointer",
									fontSize: 12.5, fontWeight: 550, lineHeight: 1.4,
									color: C.primary, background: C.layer1, border: "1px solid " + C.border2,
									fontFamily: "inherit", whiteSpace: "nowrap"
								}
							}, h(ArrowLeftIcon, { size: 14 }), "返回对话")
						)
					),
					h("div", { style: { position: "relative", flex: 1, minHeight: 0, display: "flex", flexDirection: "column" } },
						body,
						showJump && messages.length > 0
							? h("button", {
							type: "button",
							className: "dsv-btn",
							onClick: jumpToLatest,
							style: {
								position: "absolute", left: "50%", bottom: 18, transform: "translateX(-50%)",
								display: "inline-flex", alignItems: "center", gap: 6,
								padding: "7px 14px", borderRadius: 999, cursor: "pointer",
								fontSize: 12.5, color: C.primary,
								background: C.layer2, border: "1px solid " + C.border2,
								boxShadow: "0 6px 20px rgba(0,0,0,.35)", fontFamily: "inherit"
							}
						}, h(ArrowDownIcon, { size: 13 }), "回到最新")
							: null
					),
					live
						? h(Composer, { key: chatId, binding, running, onSent, getSpeech })
						: null
				);
			}

			// ---- registration ----
			ctx.effect(() => {
				const disposers = [];
				try {
					disposers.push(ctx.slots.inject("sidebar.panellist", () => ctx.slots.register({
						name: "sidebar.panellist",
						id: PANEL_ID,
						// Sits right under 自动化任务 (order 10), above the rest of the nav.
						order: 15,
						label: () => "对话"
					}, SidebarEntry)));
				} catch (e) {
					console.warn("[companion-suite-dialogue] sidebar entry registration failed:", e && e.message ? e.message : e);
				}
				try {
					disposers.push(ctx.slots.inject("main", () => ctx.slots.register({
						name: "main",
						key: PANEL_ID
					}, Panel)));
				} catch (e) {
					console.warn("[companion-suite-dialogue] main panel registration failed:", e && e.message ? e.message : e);
				}
				return () => {
					for (const dispose of disposers) {
						try { if (typeof dispose === "function") dispose(); } catch (e) { /* already disposed */ }
					}
				};
			}, NAME + ": panel registration");
		}
		//#endregion

		module.exports = { apply, inject, name: NAME };
		return module.exports;
	}
});
