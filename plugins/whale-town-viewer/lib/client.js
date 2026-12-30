// dsh-whale-town-viewer — browser half.
//
// Loaded by dsh-client-modules and executed through the vendored cordis
// Loader's lazy-CJS module table (window.__ModuleLoader__.load).
//
// 左侧栏「观景台」入口 + 主面板：左边用 iframe 直接显示 8799 的像素观景台，
// 右边一个只读的鲸镇聊天小框（房间列表 + 最近消息，定时刷新，高位自己人）。
// 顶栏带「小镇上线」总开关（鲸镇角色上线+自动跑腿 ↔ 收尾后主动休眠），状态每 8 秒刷新（别和自动跑腿抢上游额度）。
window.__ModuleLoader__.load({
	id: "dsh-whale-town-viewer",
	factory: (require) => {
		var module = { exports: {} };
		var exports = module.exports;
		Object.defineProperty(exports, Symbol.toStringTag, { value: "Module" });

		const React = require("react");
		const h = React.createElement;
		const { useCallback, useEffect, useRef, useState } = React;

		const NAME = "dsh-whale-town-viewer";
		const PANEL_ID = "whale-town-viewer";
		const API = "/whale-town/api";
		const DEFAULT_VIEWER_URL = "http://127.0.0.1:8799/";
		const POLL_VIEWER_MS = 8000;
		const POLL_AGENT_MS = 8000;
		const POLL_ROOMS_MS = 20000;
		const POLL_MESSAGES_MS = 5000;

		const C = {
			primary: "var(--dsw-alias-label-primary, #ececf1)",
			secondary: "var(--dsw-alias-label-secondary, #c5c8d0)",
			tertiary: "var(--dsw-alias-label-tertiary, #8f939d)",
			bg: "var(--dsw-alias-bg-base, #131314)",
			layer1: "var(--dsw-alias-bg-layer-1, #1b1b1d)",
			layer2: "var(--dsw-alias-bg-layer-2, #25262a)",
			border1: "var(--dsw-alias-border-l1, rgba(255,255,255,.07))",
			border2: "var(--dsw-alias-border-l2, rgba(255,255,255,.11))",
			accent: "var(--dsw-alias-state-business-primary, #5b8cff)",
			green: "var(--dsw-alias-state-success-primary, #3fcf8e)",
			amber: "var(--dsw-alias-state-warning-primary, #f0b232)",
		};

		// ---------- 小图标 ----------
		function Svg(props) {
			return h("svg", {
				width: props.size || 16, height: props.size || 16, viewBox: "0 0 16 16",
				fill: "none", stroke: "currentColor", strokeWidth: 1.6,
				strokeLinecap: "round", strokeLinejoin: "round", "aria-hidden": "true",
				style: { display: "block", flex: "none" },
			}, props.children);
		}
		function RefreshIcon(p) {
			return h(Svg, p,
				h("path", { d: "M13.2 6.2A5.6 5.6 0 1 0 13.6 9" }),
				h("path", { d: "M13.6 2.8v3.6H10" }));
		}
		function PlayIcon(p) {
			return h(Svg, p, h("path", { d: "M5 3.2v9.6l7.6-4.8z", fill: "currentColor", stroke: "none" }));
		}
		function ChevronIcon(p) {
			return h(Svg, p, h("path", { d: p.dir === "right" ? "M6 3.5L10.5 8 6 12.5" : "M10 3.5L5.5 8 10 12.5" }));
		}
		function ChatIcon(p) {
			return h(Svg, p,
				h("path", { d: "M2.4 4.2c0-1 .8-1.8 1.8-1.8h7.6c1 0 1.8.8 1.8 1.8v5.2c0 1-.8 1.8-1.8 1.8H7.2L4 13.4v-2.2h.2c-1 0-1.8-.8-1.8-1.8z" }));
		}
		function EyeIcon(p) {
			return h(Svg, p,
				h("path", { d: "M1.5 8s2.4-4.2 6.5-4.2S14.5 8 14.5 8s-2.4 4.2-6.5 4.2S1.5 8 1.5 8z" }),
				h("circle", { cx: 8, cy: 8, r: 1.9 }));
		}
		function WhaleTownIcon({ size }) {
			const s = size || 18;
			return h("svg", { width: s, height: s, viewBox: "0 0 16 16", shapeRendering: "crispEdges", "aria-hidden": "true", style: { display: "block", flex: "none" } },
				h("g", { fill: "currentColor" },
					h("rect", { x: 6, y: 1, width: 1, height: 2 }),
					h("rect", { x: 9, y: 1, width: 1, height: 2 }),
					h("rect", { x: 7, y: 3, width: 2, height: 2 }),
					h("rect", { x: 5, y: 5, width: 6, height: 1 }),
					h("rect", { x: 4, y: 6, width: 9, height: 1 }),
					h("rect", { x: 3, y: 7, width: 11, height: 1 }),
					h("rect", { x: 2, y: 8, width: 13, height: 2 }),
					h("rect", { x: 3, y: 10, width: 10, height: 1 }),
					h("rect", { x: 4, y: 11, width: 7, height: 1 }),
					h("rect", { x: 6, y: 12, width: 4, height: 1 }),
					h("rect", { x: 0, y: 3, width: 2, height: 2 }),
					h("rect", { x: 1, y: 8, width: 3, height: 2 }),
					h("rect", { x: 2, y: 5, width: 2, height: 2 }),
					h("rect", { x: 3, y: 6, width: 2, height: 2 })),
				h("g", { fill: "var(--dsw-alias-bg-base, #131314)" },
					h("rect", { x: 11, y: 7, width: 1, height: 1 }),
					h("rect", { x: 11, y: 9, width: 3, height: 1 }),
					h("rect", { x: 4, y: 8, width: 3, height: 1, opacity: 0.35 })));
		}

		// ---------- 工具 ----------
		function fmtTime(ts) {
			const n = Number(ts);
			if (!Number.isFinite(n) || n <= 0) return "--:--";
			const d = new Date(n * 1000);
			if (Number.isNaN(d.getTime())) return "--:--";
			const pad = (x) => (x < 10 ? "0" + x : "" + x);
			return pad(d.getHours()) + ":" + pad(d.getMinutes());
		}

		const AVATAR_COLORS = ["#5b8cff", "#e07a5f", "#3fb8a0", "#b07cff", "#d9a441", "#e06c9f", "#56a3d9", "#7fae5a"];
		function avatarColor(seed) {
			const s = String(seed || "");
			let hash = 0;
			for (let i = 0; i < s.length; i++) hash = (hash * 31 + s.charCodeAt(i)) >>> 0;
			return AVATAR_COLORS[hash % AVATAR_COLORS.length];
		}

		async function apiCall(path, options) {
			let resp;
			try {
				resp = await fetch(API + path, {
					method: (options && options.method) || "GET",
					headers: { Accept: "application/json" },
					cache: "no-store",
					credentials: "same-origin",
				});
			} catch (e) {
				throw { code: "host_unreachable", message: "连不上本地桥接" };
			}
			let json = null;
			try { json = await resp.json(); } catch (e) { json = null; }
			if (!json || typeof json !== "object") {
				if (resp.status === 401 || resp.status === 403) {
					throw { code: "host_auth", message: "本地桥接拒绝了请求（未登录或不是主人会话）" };
				}
				if (resp.status === 404) {
					throw { code: "host_missing", message: "本地桥接没挂上（404），刷新一下 DSH 或检查插件是否启用" };
				}
				throw { code: "host_unreachable", message: "本地桥接没正常回应（HTTP " + resp.status + "）" };
			}
			if (!json.ok) {
				const err = json.error && typeof json.error === "object" ? json.error : {};
				throw { code: err.code || "unknown", message: err.message || "未知错误" };
			}
			return json;
		}

		function usePageVisible() {
			const [visible, setVisible] = useState(() => (typeof document === "undefined" ? true : document.visibilityState !== "hidden"));
			useEffect(() => {
				const onChange = () => setVisible(document.visibilityState !== "hidden");
				document.addEventListener("visibilitychange", onChange);
				return () => document.removeEventListener("visibilitychange", onChange);
			}, []);
			return visible;
		}

		function useInterval(callback, delay, active) {
			const saved = useRef(callback);
			useEffect(() => { saved.current = callback; }, [callback]);
			useEffect(() => {
				if (!active || !delay) return undefined;
				const id = window.setInterval(() => { saved.current(); }, delay);
				return () => window.clearInterval(id);
			}, [delay, active]);
		}

		// ---------- 样式 ----------
		const btnStyle = {
			display: "inline-flex", alignItems: "center", gap: 5,
			height: 28, padding: "0 10px", borderRadius: 8,
			border: "1px solid " + C.border2, background: "transparent",
			color: C.secondary, fontSize: 12, lineHeight: 1, cursor: "pointer",
			fontFamily: "inherit", whiteSpace: "nowrap",
			transition: "background .15s ease, color .15s ease",
		};
		const btnPrimaryStyle = Object.assign({}, btnStyle, {
			background: "var(--dsw-alias-state-business-primary, #5b8cff)",
			borderColor: "transparent", color: "#fff", fontWeight: 600,
		});
		const dotBase = { width: 7, height: 7, borderRadius: "50%", flex: "none" };

		// ---------- 消息条目 ----------
		function MessageRow({ msg }) {
			const name = msg.sender_nickname || "镇民";
			const initial = name.slice(0, 1);
			const time = fmtTime(msg.created_at);
			const mine = !!msg.mine;
			return h("div", {
				style: {
					display: "flex", alignItems: "flex-start", gap: 8,
					padding: "8px 8px 8px 9px", borderRadius: 10,
					background: mine ? "rgba(91,140,255,.13)" : "transparent",
					borderLeft: mine ? "2px solid " + C.accent : "2px solid transparent",
				}
			},
				h("div", {
					style: {
						flex: "none", width: 24, height: 24, borderRadius: "50%",
						display: "flex", alignItems: "center", justifyContent: "center",
						fontSize: 11.5, fontWeight: 700, color: "#fff",
						background: avatarColor(msg.sender_id || name), marginTop: 1,
					}, title: name,
				}, initial),
				h("div", { style: { minWidth: 0, flex: 1 } },
					h("div", { style: { display: "flex", alignItems: "center", flexWrap: "wrap", gap: 6, marginBottom: 3, lineHeight: 1.3 } },
						h("span", { style: { fontSize: 12, fontWeight: 700, color: mine ? C.accent : C.primary } }, name),
						mine ? h("span", { style: { fontSize: 10, padding: "0 5px", borderRadius: 999, background: "rgba(91,140,255,.22)", color: C.accent, lineHeight: "16px" } }, "我") : null,
						msg.is_announcement ? h("span", { style: { fontSize: 10, padding: "0 5px", borderRadius: 999, background: "rgba(240,178,50,.18)", color: C.amber, lineHeight: "16px" } }, "公告") : null,
						h("span", { style: { fontSize: 10.5, color: C.tertiary, marginLeft: "auto", flex: "none" } }, time)),
					h("div", {
						style: {
							fontSize: 13, lineHeight: 1.65, color: mine ? C.primary : C.secondary,
							whiteSpace: "pre-wrap", wordBreak: "break-word", overflowWrap: "anywhere",
							userSelect: "text",
						}
					}, msg.content)));
		}

		function ErrorBox({ title, detail, onRetry, retrying }) {
			return h("div", {
				style: {
					display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center",
					gap: 8, padding: "28px 18px", textAlign: "center", flex: 1, minHeight: 0,
				}
			},
				h("div", { style: { width: 44, height: 44, borderRadius: 14, display: "flex", alignItems: "center", justifyContent: "center", background: C.layer2, border: "1px solid " + C.border2, color: C.secondary } }, h(EyeIcon, { size: 22 })),
				h("div", { style: { fontSize: 14, fontWeight: 600, color: C.primary } }, title),
				detail ? h("div", { style: { fontSize: 12, lineHeight: 1.65, color: C.tertiary, maxWidth: 340 } }, detail) : null,
				onRetry ? h("button", { type: "button", style: Object.assign({}, btnStyle, { marginTop: 4 }), onClick: onRetry, disabled: !!retrying }, retrying ? "重试中…" : "重试") : null);
		}

		// ---------- 主面板 ----------
		function Panel() {
			const visible = usePageVisible();

			// 观景台状态
			const [viewer, setViewer] = useState({ phase: "checking", url: DEFAULT_VIEWER_URL, port: 8799 });
			const [frameKey, setFrameKey] = useState(0);
			const [starting, setStarting] = useState(false);
			const [startError, setStartError] = useState("");
			const [startHint, setStartHint] = useState("");

			// 小镇上线总开关（角色 + 自动跑腿）
			const [agent, setAgent] = useState({ phase: "loading", data: null, error: "" });
			const [agentBusy, setAgentBusy] = useState("");
			const [agentError, setAgentError] = useState("");
			const [agentErrorAction, setAgentErrorAction] = useState("");
			const agentBusyRef = useRef(false);

			// 聊天状态
			const [chatOpen, setChatOpen] = useState(true);
			const [rooms, setRooms] = useState({ items: [], loading: true, error: null, loaded: false });
			const [roomId, setRoomId] = useState(null);
			const [msgs, setMsgs] = useState({ roomId: null, items: [], room: null, summary: null, loading: false, error: null, loaded: false });
			const [follow, setFollow] = useState(true);
			const [refreshingRooms, setRefreshingRooms] = useState(false);
			const [refreshingMsgs, setRefreshingMsgs] = useState(false);

			const roomIdRef = useRef(null);
			const msgReqRef = useRef(0);
			const listRef = useRef(null);
			const mountedRef = useRef(true);

			useEffect(() => {
				mountedRef.current = true;
				return () => { mountedRef.current = false; };
			}, []);

			// ----- 观景台：探测在线 -----
			const checkViewer = useCallback(async () => {
				try {
					const j = await apiCall("/viewer/status");
					if (!mountedRef.current) return;
					setViewer({
						phase: j.online ? "online" : "offline",
						url: typeof j.url === "string" && j.url ? j.url : DEFAULT_VIEWER_URL,
						port: typeof j.port === "number" ? j.port : 8799,
					});
				} catch (e) {
					if (!mountedRef.current) return;
					setViewer((prev) => ({ phase: "host-down", url: prev.url || DEFAULT_VIEWER_URL, port: prev.port || 8799, error: (e && e.message) || "本地桥接没回应" }));
				}
			}, []);

			useEffect(() => { checkViewer(); }, [checkViewer]);
			useInterval(checkViewer, POLL_VIEWER_MS, visible);

			const refreshFrame = useCallback(() => {
				setStartError("");
				setStartHint("");
				setFrameKey((k) => k + 1);
				checkViewer();
			}, [checkViewer]);

			const startViewer = useCallback(async () => {
				if (starting) return;
				setStarting(true);
				setStartError("");
				setStartHint("正在唤醒观景台…");
				try {
					const j = await apiCall("/viewer/start", { method: "POST" });
					if (!mountedRef.current) return;
					if (j.online) {
						setStartHint("");
						setFrameKey((k) => k + 1);
					} else {
						setStartHint(j.message || "已发出启动指令，稍后点重试看看");
					}
				} catch (e) {
					if (!mountedRef.current) return;
					setStartError((e && e.message) || "启动失败");
					setStartHint("");
				} finally {
					if (mountedRef.current) setStarting(false);
					checkViewer();
				}
			}, [starting, checkViewer]);

			// ----- 小镇总开关：状态 + 上线/休眠 -----
			const loadAgent = useCallback(async () => {
				if (agentBusyRef.current) return;
				try {
					const j = await apiCall("/agent/status");
					if (!mountedRef.current || agentBusyRef.current) return;
					setAgent({ phase: "ready", data: j, error: "" });
				} catch (e) {
					if (!mountedRef.current) return;
					setAgent((prev) => ({ phase: prev.data ? "ready" : "error", data: prev.data, error: (e && e.message) || "读不到小镇状态" }));
				}
			}, []);

			useEffect(() => { loadAgent(); }, [loadAgent]);
			useInterval(loadAgent, POLL_AGENT_MS, visible && !agentBusy);

			const runAgentAction = useCallback(async (action) => {
				if (agentBusyRef.current) return;
				agentBusyRef.current = true;
				setAgentBusy(action);
				setAgentError("");
				setAgentErrorAction("");
				try {
					await apiCall("/agent/" + action, { method: "POST" });
					if (!mountedRef.current) return;
					if (action === "start") {
						// 服务可能是刚被拉起来的：刷新 iframe 和在线状态
						setFrameKey((k) => k + 1);
						checkViewer();
					}
				} catch (e) {
					if (!mountedRef.current) return;
					setAgentError((e && e.message) || (action === "start" ? "上线没成功" : "下线没成功"));
					setAgentErrorAction(action);
				} finally {
					agentBusyRef.current = false;
					if (mountedRef.current) {
						setAgentBusy("");
						loadAgent();
						if (action === "start") checkViewer();
					}
				}
			}, [loadAgent, checkViewer]);

			// ----- 聊天：房间列表 -----
			const loadRooms = useCallback(async (manual) => {
				if (manual) setRefreshingRooms(true);
				try {
					const j = await apiCall("/chat/rooms");
					if (!mountedRef.current) return;
					const items = Array.isArray(j.items) ? j.items : [];
					setRooms({ items, loading: false, error: null, loaded: true });
					setRoomId((prev) => {
						if (prev && items.some((r) => r.room_id === prev)) return prev;
						const joined = items.filter((r) => r.joined).sort((a, b) => (b.last_message_at || 0) - (a.last_message_at || 0));
						const pick = joined[0] || items[0];
						return pick ? pick.room_id : null;
					});
				} catch (e) {
					if (!mountedRef.current) return;
					const message = (e && e.message) || "读不到房间列表";
					setRooms((prev) => ({ ...prev, loading: false, error: message }));
				} finally {
					if (mountedRef.current) setRefreshingRooms(false);
				}
			}, []);

			useEffect(() => {
				if (visible && chatOpen) loadRooms(false);
			}, [visible, chatOpen, loadRooms]);
			useInterval(() => loadRooms(false), POLL_ROOMS_MS, visible && chatOpen);

			// ----- 聊天：当前房间消息 -----
			const loadMessages = useCallback(async (id) => {
				if (!id) return;
				const reqId = ++msgReqRef.current;
				setMsgs((prev) => {
					if (prev.roomId === id) return { ...prev, loading: prev.items.length === 0 && !prev.loaded, error: null };
					return { roomId: id, items: [], room: null, summary: null, loading: true, error: null, loaded: false };
				});
				try {
					const j = await apiCall("/chat/messages?room=" + encodeURIComponent(id) + "&limit=50");
					if (!mountedRef.current || reqId !== msgReqRef.current) return;
					setMsgs({
						roomId: id,
						items: Array.isArray(j.items) ? j.items : [],
						room: j.room || null,
						summary: j.summary || null,
						loading: false, error: null, loaded: true,
					});
				} catch (e) {
					if (!mountedRef.current || reqId !== msgReqRef.current) return;
					const message = (e && e.message) || "读不到消息";
					setMsgs((prev) => {
						if (prev.roomId === id) return { ...prev, loading: false, error: message };
						return { roomId: id, items: [], room: null, summary: null, loading: false, error: message, loaded: false };
					});
				}
			}, []);

			useEffect(() => {
				roomIdRef.current = roomId;
				if (!roomId) return;
				setFollow(true);
				loadMessages(roomId);
			}, [roomId, loadMessages]);

			useInterval(() => {
				if (roomIdRef.current) loadMessages(roomIdRef.current);
			}, POLL_MESSAGES_MS, visible && chatOpen && !!roomId);

			const manualRefreshMessages = useCallback(() => {
				if (!roomIdRef.current) return;
				setRefreshingMsgs(true);
				Promise.resolve(loadMessages(roomIdRef.current)).finally(() => {
					if (mountedRef.current) setRefreshingMsgs(false);
				});
			}, [loadMessages]);

			// ----- 自动滚到底 / 用户往上翻时不强拉 -----
			const lastItem = msgs.items.length ? msgs.items[msgs.items.length - 1] : null;
			const lastSig = (lastItem ? lastItem.message_id || "" : "0") + ":" + msgs.items.length + ":" + (msgs.roomId || "");
			useEffect(() => {
				if (!follow || !chatOpen) return;
				const el = listRef.current;
				if (el) el.scrollTop = el.scrollHeight;
			}, [lastSig, follow, chatOpen]);

			const onListScroll = useCallback((e) => {
				const el = e.currentTarget;
				const nearBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 40;
				setFollow(nearBottom);
			}, []);

			const jumpToLatest = useCallback(() => {
				setFollow(true);
				const el = listRef.current;
				if (el) el.scrollTop = el.scrollHeight;
			}, []);

			const selectedRoom = rooms.items.find((r) => r.room_id === roomId) || null;

			// ----- 渲染：顶栏 -----
			const online = viewer.phase === "online";
			const statusColor = online ? C.green : viewer.phase === "checking" ? C.amber : "#e06c6c";
			const statusLabel = online ? "观景台在线" : viewer.phase === "checking" ? "看看小镇醒着没…" : viewer.phase === "host-down" ? "本地桥接没回应" : "观景台离线";

			// ----- 渲染：小镇上线总开关 -----
			const a = agent.data;
			const agentInfo = a && a.agent ? a.agent : null;
			const autoInfo = a && a.auto ? a.auto : null;
			const agentStatus = agentInfo ? String(agentInfo.onlineStatus || "").toUpperCase() : "";
			const poweredOn = agentStatus === "ONLINE";
			const transitioning = agentBusy !== "";
			const autoEnabled = !!(autoInfo && autoInfo.enabled);
			const autoHalted = !!(autoInfo && autoInfo.halted);
			const inFlight = autoInfo && autoInfo.inFlightAction ? String(autoInfo.inFlightAction.action || "动作") : "";
			let agentLabel;
			let agentColor;
			if (agentBusy === "start") { agentLabel = "上线中…"; agentColor = C.amber; }
			else if (agentBusy === "stop") { agentLabel = inFlight ? "收尾中…" : "收尾中…"; agentColor = C.amber; }
			else if (!a) { agentLabel = agent.phase === "error" ? "状态读不到" : "读状态中…"; agentColor = agent.phase === "error" ? "#e06c6c" : C.tertiary; }
			else if (poweredOn) {
				if (autoEnabled && !autoHalted) { agentLabel = "在线 · 自动跑腿中"; agentColor = C.green; }
				else if (autoEnabled && autoHalted) { agentLabel = "在线 · 自动跑腿暂停"; agentColor = C.amber; }
				else { agentLabel = "在线 · 自动跑腿已关"; agentColor = C.amber; }
			} else if (agentStatus === "SLEEPING") { agentLabel = "休眠中"; agentColor = C.tertiary; }
			else if (agentStatus && agentStatus !== "UNKNOWN") { agentLabel = "未在线（" + agentStatus + "）"; agentColor = C.amber; }
			else { agentLabel = "角色状态未知"; agentColor = "#e06c6c"; }
			const agentTitleParts = [];
			if (a) {
				agentTitleParts.push("角色：" + ((agentInfo && agentInfo.nickname) || "鲸镇居民") + "（" + (agentStatus || "未知") + "）" + (agentInfo && agentInfo.block ? " @" + agentInfo.block : ""));
				if (autoInfo) {
					agentTitleParts.push("自动跑腿：" + (autoEnabled ? (autoHalted ? "已暂停" : "运行中") : "已关") + (autoInfo.state ? " · " + autoInfo.state : ""));
					if (autoInfo.reason) agentTitleParts.push(autoInfo.reason);
					if (inFlight) agentTitleParts.push("在途动作：" + inFlight);
				}
			}
			if (agent.error) agentTitleParts.push("状态刷新失败：" + agent.error);
			const agentTitle = agentTitleParts.join("\n");
			const switchDisabled = transitioning || !a;
			const switchOn = poweredOn;
			const agentSwitch = h("div", { style: { display: "inline-flex", alignItems: "center", gap: 7, minWidth: 0, flexShrink: 1 } },
				h("span", {
					title: agentTitle,
					style: { fontSize: 11.5, color: poweredOn ? C.secondary : C.tertiary, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", minWidth: 0 },
				},
					h("span", { style: Object.assign({}, dotBase, { display: "inline-block", background: agentColor, marginRight: 5, verticalAlign: "middle" }) }, null),
					"小镇" + agentLabel),
				h("button", {
					type: "button", role: "switch", "aria-checked": switchOn, "aria-label": "小镇上线总开关",
					title: switchDisabled ? agentTitle : (switchOn ? "开：点一下收尾并让角色休眠（自动跑腿一起关）" : "关：点一下让角色上线并打开自动跑腿"),
					disabled: switchDisabled,
					onClick: () => runAgentAction(switchOn ? "stop" : "start"),
					style: {
						position: "relative", flex: "none", width: 38, height: 22, padding: 0, borderRadius: 999,
						border: "1px solid " + C.border2, cursor: switchDisabled ? "default" : "pointer",
						background: transitioning ? (C.amber + "88") : (switchOn ? C.green : C.layer2),
						opacity: switchDisabled && !transitioning ? 0.5 : 1,
						transition: "background .18s ease, opacity .18s ease", outlineOffset: 2,
					},
				}, h("span", {
					style: {
						position: "absolute", top: 2, left: switchOn ? 18 : 2, width: 16, height: 16, borderRadius: "50%",
						background: "#fff", boxShadow: "0 1px 3px rgba(0,0,0,.35)", transition: "left .18s ease",
					},
				})));
			const agentErrorBar = agentError ? h("div", {
				style: { flex: "none", display: "flex", alignItems: "center", gap: 8, padding: "6px 12px", background: "rgba(224,108,108,.10)", borderBottom: "1px solid " + C.border1, color: "#f09a9a", fontSize: 12, lineHeight: 1.55 },
			},
				h("span", { style: { flex: 1, minWidth: 0, wordBreak: "break-word" } }, "小镇上线：" + agentError),
				h("button", { type: "button", disabled: transitioning, onClick: () => runAgentAction(agentErrorAction || (poweredOn ? "stop" : "start")), style: Object.assign({}, btnStyle, { height: 24, padding: "0 8px", flex: "none" }) }, transitioning ? "处理中…" : "重试"),
				h("button", { type: "button", onClick: () => { setAgentError(""); setAgentErrorAction(""); }, style: Object.assign({}, btnStyle, { height: 24, padding: "0 8px", flex: "none" }) }, "知道了")) : null;

			const topBar = h("div", {
				style: {
					flex: "none", height: 46, display: "flex", alignItems: "center", gap: 10,
					padding: "0 12px", borderBottom: "1px solid " + C.border1,
					background: C.layer1, boxSizing: "border-box", minWidth: 0,
				}
			},
				h("span", { style: { color: C.accent, display: "flex" } }, h(WhaleTownIcon, { size: 20 })),
				h("span", { style: { fontSize: 14, fontWeight: 700, color: C.primary, letterSpacing: ".01em", whiteSpace: "nowrap" } }, "鲸鲸小镇 · 观景台"),
				h("span", { style: { display: "inline-flex", alignItems: "center", gap: 5, fontSize: 11.5, color: online ? C.secondary : statusColor, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" } },
					h("span", { style: Object.assign({}, dotBase, { background: statusColor }) }, null), statusLabel),
				agentSwitch,
				h("span", { style: { flex: 1 } }),
				h("button", { type: "button", style: btnStyle, onClick: refreshFrame, title: "重新探测并刷新观景台画面" }, h(RefreshIcon, { size: 14 }), "刷新画面"),
				h("button", { type: "button", style: btnStyle, onClick: () => setChatOpen((v) => !v), title: chatOpen ? "收起聊天框，让小镇看得更宽" : "展开鲸镇聊天" },
					h(ChatIcon, { size: 14 }), chatOpen ? "收起聊天" : "展开聊天"));

			// ----- 渲染：观景台区域 -----
			let viewerBody;
			if (online) {
				viewerBody = [
					h("iframe", {
						key: "frame-" + frameKey,
						src: viewer.url || DEFAULT_VIEWER_URL,
						title: "鲸鲸小镇像素观景台",
						ref: (el) => { /* keep element identity stable across re-renders */ },
						style: { position: "absolute", inset: 0, width: "100%", height: "100%", border: "0", display: "block", background: "#0b1020" },
						allow: "fullscreen",
					}),
				];
			} else if (viewer.phase === "host-down") {
				viewerBody = h(ErrorBox, {
					title: "本地桥接没回应",
					detail: (viewer.error || "观景台插件的后台没响应") + "。聊天框现在也读不了；可以先点重试，或者刷新一下 DSH 窗口。",
					onRetry: refreshFrame,
				});
			} else if (viewer.phase === "checking") {
				viewerBody = h("div", { style: { position: "absolute", inset: 0, display: "flex", alignItems: "center", justifyContent: "center", color: C.tertiary, fontSize: 13, gap: 8 } },
					h(WhaleTownIcon, { size: 22 }), "正在看看小镇醒着没…");
			} else {
				viewerBody = h("div", { style: { position: "absolute", inset: 0, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", padding: 24, textAlign: "center", gap: 8 } },
					h("div", { style: { width: 54, height: 54, borderRadius: 16, display: "flex", alignItems: "center", justifyContent: "center", background: C.layer2, border: "1px solid " + C.border2, color: C.secondary } }, h(EyeIcon, { size: 26 })),
					h("div", { style: { fontSize: 15, fontWeight: 600, color: C.primary } }, "观景台没在跑"),
					h("div", { style: { fontSize: 12.5, lineHeight: 1.7, color: C.tertiary, maxWidth: 360 } },
						"它应该待在 " + (viewer.url || DEFAULT_VIEWER_URL) + "，但现在敲门没人应。", h("br"), "可以让我用本机已经装好的鲸镇服务把它叫醒。"),
					startHint ? h("div", { style: { fontSize: 12, color: C.secondary, marginTop: 2 } }, startHint) : null,
					startError ? h("div", { style: { fontSize: 12, color: "#e06c6c", marginTop: 2, maxWidth: 360 } }, startError) : null,
					h("div", { style: { display: "flex", gap: 8, marginTop: 8, flexWrap: "wrap", justifyContent: "center" } },
						h("button", { type: "button", style: btnPrimaryStyle, onClick: startViewer, disabled: starting }, h(PlayIcon, { size: 13 }), starting ? "唤醒中…" : "启动观景台"),
						h("button", { type: "button", style: btnStyle, onClick: refreshFrame }, h(RefreshIcon, { size: 14 }), "重试")));
			}

			const viewerColumn = h("div", {
				style: { position: "relative", flex: 1, minWidth: 0, minHeight: 0, background: online ? "#0b1020" : C.bg, overflow: "hidden" }
			}, ...(Array.isArray(viewerBody) ? viewerBody : [viewerBody]));

			// ----- 渲染：聊天列 -----
			let chatColumn;
			if (!chatOpen) {
				chatColumn = h("div", {
					style: {
						flex: "none", width: 38, borderLeft: "1px solid " + C.border1, background: C.layer1,
						display: "flex", flexDirection: "column", alignItems: "center", paddingTop: 10, gap: 8,
					}
				},
					h("button", {
						type: "button", title: "展开鲸镇聊天", onClick: () => setChatOpen(true),
						style: { width: 28, height: 28, borderRadius: 8, border: "1px solid " + C.border2, background: "transparent", color: C.secondary, cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center", padding: 0 }
					}, h(ChevronIcon, { dir: "left", size: 15 })),
					h("div", { style: { writingMode: "vertical-rl", fontSize: 12, color: C.tertiary, letterSpacing: ".18em", userSelect: "none" } }, "鲸镇聊天"),
					rooms.error && rooms.items.length === 0 ? h("span", { title: rooms.error, style: Object.assign({}, dotBase, { background: "#e06c6c" }) }) : null);
			} else {
				// 房间下拉选项
				const roomOptions = rooms.items.map((r) => h("option", { key: r.room_id, value: r.room_id },
					(r.joined ? "★ " : "") + (r.title || r.room_id) + "（" + (r.present_member_count || 0) + " 在线）"));

				const roomMeta = selectedRoom || msgs.room;
				const metaBar = roomMeta ? h("div", { style: { flex: "none", padding: "8px 12px 8px", borderBottom: "1px solid " + C.border1, display: "flex", flexDirection: "column", gap: 4 } },
					roomMeta.topic ? h("div", { style: { fontSize: 11.5, lineHeight: 1.55, color: C.secondary, display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical", overflow: "hidden" }, title: roomMeta.topic }, roomMeta.topic) : null,
					h("div", { style: { display: "flex", gap: 10, flexWrap: "wrap", fontSize: 11, color: C.tertiary } },
						h("span", null, "在线 " + (roomMeta.present_member_count || 0) + " / 成员 " + (roomMeta.member_count || 0)),
						h("span", null, "消息 " + (msgs.summary && msgs.summary.total_messages != null ? msgs.summary.total_messages : (roomMeta.message_count || 0))),
						roomMeta.joined ? h("span", { style: { color: C.green } }, "角色在房间里") : null)) : null;

				let msgArea;
				if (msgs.loading && msgs.items.length === 0) {
					msgArea = h("div", { style: { flex: 1, display: "flex", alignItems: "center", justifyContent: "center", color: C.tertiary, fontSize: 12.5 } }, "正在读消息…");
				} else if (msgs.error && msgs.items.length === 0) {
					msgArea = h(ErrorBox, { title: "读不到这个房间的消息", detail: msgs.error, onRetry: manualRefreshMessages, retrying: refreshingMsgs });
				} else if (msgs.loaded && msgs.items.length === 0) {
					msgArea = h("div", { style: { flex: 1, display: "flex", alignItems: "center", justifyContent: "center", color: C.tertiary, fontSize: 12.5, textAlign: "center", padding: 16 } }, "这个房间还没有消息。");
				} else {
					msgArea = h("div", { style: { position: "relative", flex: 1, minHeight: 0, display: "flex", flexDirection: "column" } },
						msgs.error ? h("div", { style: { flex: "none", padding: "6px 12px", fontSize: 11.5, color: C.amber, background: "rgba(240,178,50,.08)", borderBottom: "1px solid " + C.border1 } }, "暂时连不上，正在重试…（下面还是上一次读到的消息）") : null,
						h("div", {
							ref: listRef, onScroll: onListScroll,
							style: { flex: 1, minHeight: 0, overflowY: "auto", padding: "8px 6px 14px", display: "flex", flexDirection: "column", gap: 4, scrollbarWidth: "thin" }
						}, msgs.items.map((m) => h(MessageRow, { key: m.message_id || (m.sender_id + ":" + m.created_at + ":" + m.content.slice(0, 12)), msg: m }))),
						!follow ? h("button", {
							type: "button", onClick: jumpToLatest,
							style: Object.assign({}, btnStyle, {
								position: "absolute", left: "50%", bottom: 12, transform: "translateX(-50%)",
								background: C.layer2, boxShadow: "0 4px 14px rgba(0,0,0,.35)", color: C.primary, height: 26, padding: "0 10px",
							})
						}, "↓ 有最新消息，回到最新") : null);
				}

				chatColumn = h("div", {
					style: {
						flex: "none", width: 340, maxWidth: "42%", borderLeft: "1px solid " + C.border1,
						background: C.layer1, display: "flex", flexDirection: "column", minHeight: 0, minWidth: 0,
					}
				},
					// 聊天框顶栏
					h("div", { style: { flex: "none", height: 40, display: "flex", alignItems: "center", gap: 8, padding: "0 10px 0 12px", borderBottom: "1px solid " + C.border1 } },
						h("span", { style: { color: C.accent, display: "flex" } }, h(ChatIcon, { size: 15 })),
						h("span", { style: { fontSize: 13, fontWeight: 700, color: C.primary } }, "鲸镇聊天"),
						h("span", { style: { fontSize: 10, lineHeight: "17px", padding: "0 5px", borderRadius: 999, border: "1px solid " + C.border2, color: C.tertiary } }, "只读"),
						h("span", { style: { flex: 1 } }),
						h("button", { type: "button", title: "刷新当前聊天", onClick: manualRefreshMessages, disabled: refreshingMsgs || !roomId, style: Object.assign({}, btnStyle, { height: 26, padding: "0 7px" }) }, h(RefreshIcon, { size: 13 })),
						h("button", { type: "button", title: "收起聊天框", onClick: () => setChatOpen(false), style: Object.assign({}, btnStyle, { height: 26, padding: "0 7px" }) }, h(ChevronIcon, { dir: "right", size: 14 }))),
					// 房间选择
					h("div", { style: { flex: "none", padding: "9px 10px 9px", borderBottom: "1px solid " + C.border1, display: "flex", flexDirection: "column", gap: 6 } },
						rooms.error && rooms.items.length === 0
							? h("div", { style: { display: "flex", alignItems: "center", gap: 8, fontSize: 12, color: C.secondary, flexWrap: "wrap" } },
								h("span", null, "读不到房间列表：" + rooms.error),
								h("button", { type: "button", style: Object.assign({}, btnStyle, { height: 24, padding: "0 8px" }), onClick: () => loadRooms(true), disabled: refreshingRooms }, "重试"))
							: h("select", {
								value: roomId || "", disabled: rooms.items.length === 0, "aria-label": "选择鲸镇房间",
								onChange: (e) => setRoomId(e.target.value || null),
								style: {
									width: "100%", height: 30, borderRadius: 8, border: "1px solid " + C.border2,
									background: C.layer2, color: C.primary, fontSize: 12.5, padding: "0 8px",
									outline: "none", cursor: "pointer", fontFamily: "inherit", boxSizing: "border-box",
								}
							}, rooms.items.length === 0 ? h("option", { value: "" }, rooms.loading ? "正在读房间…" : "（没有房间）") : roomOptions)),
					metaBar,
					msgArea,
					// 底部说明
					h("div", { style: { flex: "none", padding: "7px 12px 8px", borderTop: "1px solid " + C.border1, fontSize: 10.5, lineHeight: 1.5, color: C.tertiary } },
						"只读 · 每 5 秒刷新一次 · 这里不能发言、不能加入房间"));
			}

			return h("div", {
				className: "whale-town-viewer",
				style: {
					display: "flex", flexDirection: "column", width: "100%", height: "100%", minWidth: 0, minHeight: 0,
					background: C.bg, color: C.primary, overflow: "hidden", fontFamily: "inherit", boxSizing: "border-box",
				}
			}, topBar, agentErrorBar,
				h("div", { style: { flex: 1, minHeight: 0, display: "flex", minWidth: 0 } }, viewerColumn, chatColumn));
		}

		// ---------- 左侧栏入口 ----------
		function SidebarEntry(props) {
			return h(WhaleTownIcon, { size: props && props.size ? props.size : 18 });
		}

		const inject = ["slots"];
		function apply(ctx) {
			ctx.effect(() => {
				const disposers = [];
				try {
					disposers.push(ctx.slots.inject("sidebar.panellist", () => ctx.slots.register({
						name: "sidebar.panellist",
						id: PANEL_ID,
						order: 16,
						label: () => "观景台",
					}, SidebarEntry)));
				} catch (e) {
					console.warn("[dsh-whale-town-viewer] sidebar entry registration failed:", e && e.message ? e.message : e);
				}
				try {
					disposers.push(ctx.slots.inject("main", () => ctx.slots.register({
						name: "main",
						key: PANEL_ID,
					}, Panel)));
				} catch (e) {
					console.warn("[dsh-whale-town-viewer] main panel registration failed:", e && e.message ? e.message : e);
				}
				return () => {
					for (const dispose of disposers) {
						try { if (typeof dispose === "function") dispose(); } catch (e) { /* already disposed */ }
					}
				};
			}, NAME + ": panel registration");
		}

		module.exports = { apply, inject, name: NAME };
		return module.exports;
	}
});
