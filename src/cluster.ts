// A small leader-election simulation (Raft-style, simplified) drawn in SVG.
// Five nodes, randomised election timeouts, heartbeats, majority votes.
// Click a node to kill or revive it.

const NS = "http://www.w3.org/2000/svg";
const N = 5;
const QUORUM = Math.floor(N / 2) + 1;
const HEARTBEAT = 1100;
const TRAVEL = 520;
const RING_R = 33;
const RING_C = 2 * Math.PI * RING_R;

type Role = "follower" | "candidate" | "leader" | "dead";
type MsgType = "hb" | "req" | "vote";

interface NodeState {
  id: number;
  x: number;
  y: number;
  role: Role;
  term: number;
  votedFor: number | null;
  votes: number;
  timeout: number;
  timeoutMax: number;
  hb: number;
  g: SVGGElement;
  ring: SVGCircleElement;
  sub: SVGTextElement;
}

interface Msg {
  from: number;
  to: number;
  type: MsgType;
  term: number;
  t: number;
  el: SVGCircleElement;
}

function el<K extends keyof SVGElementTagNameMap>(
  tag: K,
  attrs: Record<string, string | number>,
): SVGElementTagNameMap[K] {
  const e = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, String(v));
  return e;
}

const electionTimeout = () => 2600 + Math.random() * 2200;

export function mountCluster(
  svg: SVGSVGElement,
  logEl: HTMLElement,
  statusEl: HTMLElement,
): void {
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const edges = el("g", { class: "edges" });
  const msgLayer = el("g", { class: "msgs" });
  const nodeLayer = el("g", { class: "nodes" });
  svg.append(edges, msgLayer, nodeLayer);

  const nodes: NodeState[] = [];
  let msgs: Msg[] = [];
  const log: string[] = [];

  const name = (i: number) => `n${i + 1}`;

  function say(line: string) {
    log.unshift(line);
    if (log.length > 5) log.pop();
    logEl.replaceChildren(
      ...log.map((l) => {
        const li = document.createElement("li");
        li.textContent = l;
        return li;
      }),
    );
  }

  function resetTimeout(n: NodeState, value = electionTimeout()) {
    n.timeout = value;
    n.timeoutMax = value;
  }

  function send(from: number, to: number, type: MsgType, term: number) {
    const dot = el("circle", { r: type === "hb" ? 3.5 : 4.5, class: `msg msg-${type}` });
    msgLayer.append(dot);
    msgs.push({ from, to, type, term, t: 0, el: dot });
  }

  function broadcast(n: NodeState, type: MsgType) {
    for (const other of nodes) if (other.id !== n.id) send(n.id, other.id, type, n.term);
  }

  function toggle(n: NodeState) {
    if (n.role === "dead") {
      n.role = "follower";
      n.votedFor = null;
      resetTimeout(n);
      say(`${name(n.id)} is back online`);
    } else {
      const wasLeader = n.role === "leader";
      n.role = "dead";
      say(wasLeader ? `${name(n.id)} killed — it was the leader` : `${name(n.id)} killed`);
    }
    paint();
  }

  // Build nodes on a pentagon.
  for (let i = 0; i < N; i++) {
    const a = -Math.PI / 2 + (i * 2 * Math.PI) / N;
    const x = 200 + Math.cos(a) * 138;
    const y = 204 + Math.sin(a) * 138;
    const g = el("g", {
      class: "node",
      transform: `translate(${x.toFixed(1)} ${y.toFixed(1)})`,
      tabindex: 0,
      role: "button",
    });
    const ring = el("circle", {
      class: "ring",
      r: RING_R,
      "stroke-dasharray": RING_C.toFixed(2),
      transform: "rotate(-90)",
    });
    const body = el("circle", { class: "body", r: 25 });
    const label = el("text", { class: "label", y: 5 });
    label.textContent = name(i);
    const sub = el("text", { class: "sub", y: 54 });
    g.append(ring, body, label, sub);
    nodeLayer.append(g);

    const n: NodeState = {
      id: i, x, y, role: "follower", term: 0, votedFor: null, votes: 0,
      timeout: 0, timeoutMax: 1, hb: 0, g, ring, sub,
    };
    resetTimeout(n, 700 + Math.random() * 1600);
    nodes.push(n);

    g.addEventListener("click", () => toggle(n));
    g.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        toggle(n);
      }
    });
  }

  for (let i = 0; i < N; i++)
    for (let j = i + 1; j < N; j++)
      edges.append(
        el("line", { x1: nodes[i].x, y1: nodes[i].y, x2: nodes[j].x, y2: nodes[j].y }),
      );

  function deliver(m: Msg) {
    const n = nodes[m.to];
    if (n.role === "dead") return;

    if (m.term > n.term) {
      n.term = m.term;
      n.votedFor = null;
      if (n.role !== "follower") n.role = "follower";
    }
    if (m.term < n.term) return;

    if (m.type === "hb") {
      if (n.role === "candidate") n.role = "follower";
      if (n.role === "follower") resetTimeout(n);
    } else if (m.type === "req") {
      if (n.role === "follower" && (n.votedFor === null || n.votedFor === m.from)) {
        n.votedFor = m.from;
        resetTimeout(n);
        send(n.id, m.from, "vote", n.term);
      }
    } else if (n.role === "candidate") {
      n.votes++;
      if (n.votes === QUORUM) {
        n.role = "leader";
        n.hb = 0;
        say(`term ${n.term} · ${name(n.id)} elected with ${n.votes}/${N} votes`);
      }
    }
  }

  function step(dt: number) {
    for (const n of nodes) {
      if (n.role === "dead") continue;
      if (n.role === "leader") {
        n.hb -= dt;
        if (n.hb <= 0) {
          broadcast(n, "hb");
          n.hb = HEARTBEAT;
        }
        continue;
      }
      n.timeout -= dt;
      if (n.timeout <= 0) {
        n.role = "candidate";
        n.term++;
        n.votedFor = n.id;
        n.votes = 1;
        resetTimeout(n);
        say(`term ${n.term} · ${name(n.id)} timed out, asks for votes`);
        broadcast(n, "req");
      }
    }

    const arrived: Msg[] = [];
    for (const m of msgs) {
      m.t += dt / TRAVEL;
      if (m.t >= 1) arrived.push(m);
    }
    if (arrived.length) {
      msgs = msgs.filter((m) => m.t < 1);
      for (const m of arrived) {
        m.el.remove();
        deliver(m);
      }
    }
  }

  function paint() {
    let leader: NodeState | undefined;
    let alive = 0;
    let term = 0;
    for (const n of nodes) {
      n.g.dataset.role = n.role;
      n.g.setAttribute(
        "aria-label",
        `${name(n.id)}, ${n.role}. Press to ${n.role === "dead" ? "revive" : "kill"}.`,
      );
      n.sub.textContent = n.role === "follower" ? "" : n.role;
      const waiting = n.role === "follower" || n.role === "candidate";
      const left = waiting ? Math.max(0, n.timeout / n.timeoutMax) : 0;
      n.ring.setAttribute("stroke-dashoffset", (RING_C * (1 - left)).toFixed(2));
      if (n.role !== "dead") {
        alive++;
        term = Math.max(term, n.term);
        // With a partitioned minority a stale leader can linger; show the newest.
        if (n.role === "leader" && (!leader || n.term > leader.term)) leader = n;
      }
    }
    for (const m of msgs) {
      const a = nodes[m.from];
      const b = nodes[m.to];
      m.el.setAttribute("cx", (a.x + (b.x - a.x) * m.t).toFixed(1));
      m.el.setAttribute("cy", (a.y + (b.y - a.y) * m.t).toFixed(1));
    }
    const quorum = alive >= QUORUM;
    statusEl.dataset.state = quorum ? (leader ? "ok" : "electing") : "down";
    statusEl.textContent = !quorum
      ? `term ${term} · ${alive}/${N} alive · no quorum, nobody can win`
      : leader
        ? `term ${term} · leader ${name(leader.id)} · ${alive}/${N} alive`
        : `term ${term} · electing · ${alive}/${N} alive`;
  }

  if (reduced) {
    // No animation: show a settled cluster.
    const n = nodes[0];
    n.role = "leader";
    for (const x of nodes) x.term = 1;
    say("term 1 · n1 elected with 3/5 votes");
    paint();
    return;
  }

  let visible = true;
  new IntersectionObserver(([entry]) => (visible = entry.isIntersecting)).observe(svg);

  let last = performance.now();
  function frame(now: number) {
    const dt = Math.min(now - last, 100);
    last = now;
    if (visible) {
      step(dt);
      paint();
    }
    requestAnimationFrame(frame);
  }
  say("5 nodes booted, no leader yet");
  requestAnimationFrame(frame);
}
