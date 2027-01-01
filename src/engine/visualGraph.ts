/**
 * AlpenCore Visual Scripting Graph System.
 *
 * Connects GameBehaviour lifecycle events, condition/branch gates, variables,
 * reusable sub-graph macros, and physics/world actions as a directed acyclic
 * execution graph and compiles deterministically into clean, idiomatic
 * C#-style TypeScript extending `GameBehaviour`.
 */
import type { ParticlePreset } from './particles';

export type VisualNodeCategory = 'event' | 'condition' | 'action';

export type VisualNodeType =
  | 'event_awake'
  | 'event_start'
  | 'event_fixed_update'
  | 'event_collision_enter'
  | 'event_trigger_enter'
  | 'cond_input_axis'
  | 'cond_primary_pressed'
  | 'cond_grounded'
  | 'cond_impact_min'
  | 'cond_tick_interval'
  | 'cond_zone_match'
  | 'cond_branch'
  | 'cond_var_compare'
  | 'act_set_var'
  | 'act_add_force'
  | 'act_add_impulse'
  | 'act_set_velocity'
  | 'act_rotate'
  | 'act_bob'
  | 'act_add_score'
  | 'act_emit_burst'
  | 'act_call_subgraph'
  | 'act_win'
  | 'act_lose'
  | 'act_log';

export type VisualParamValue = string | number | boolean;

export type VisualEdgeBranch = 'next' | 'true' | 'false';

export interface VisualVariable {
  id: string;
  name: string;
  kind: 'number' | 'boolean' | 'string';
  initialValue: VisualParamValue;
}

export interface VisualNodeParamDef {
  key: string;
  label: string;
  kind: 'number' | 'text' | 'boolean' | 'select';
  defaultValue: VisualParamValue;
  options?: Array<{ value: string; label: string }>;
  step?: number;
  min?: number;
  max?: number;
}

export interface VisualNodeSpec {
  type: VisualNodeType;
  label: string;
  category: VisualNodeCategory;
  description: string;
  hasInput: boolean;
  hasOutput: boolean;
  /** True for If/Else branching nodes with separate true/false output pins. */
  isBranch?: boolean;
  params: VisualNodeParamDef[];
}

export interface VisualNode {
  id: string;
  type: VisualNodeType;
  x: number;
  y: number;
  params: Record<string, VisualParamValue>;
}

export interface VisualEdge {
  id: string;
  fromNodeId: string;
  toNodeId: string;
  branch?: VisualEdgeBranch;
}

export interface VisualScriptGraph {
  id: string;
  name: string;
  className: string;
  scriptId?: string;
  variables?: VisualVariable[];
  nodes: VisualNode[];
  edges: VisualEdge[];
  updatedAt: number;
}

export interface CompiledVisualGraph {
  className: string;
  source: string;
  warnings: string[];
}

export interface CompileVisualGraphOptions {
  /** Optional library of graphs for resolving `act_call_subgraph` macro nodes. */
  allGraphs?: VisualScriptGraph[];
  /** Inject lightweight `this.world.__pulseNode?.(...)` calls for live Play-mode highlighting. */
  instrumentPulses?: boolean;
}

export const VISUAL_NODE_SPECS: Record<VisualNodeType, VisualNodeSpec> = {
  event_awake: {
    type: 'event_awake',
    label: 'On Awake',
    category: 'event',
    description: 'Fires once when the entity enters Play mode.',
    hasInput: false,
    hasOutput: true,
    params: [],
  },
  event_start: {
    type: 'event_start',
    label: 'On Start',
    category: 'event',
    description: 'Fires once before the first fixed physics tick.',
    hasInput: false,
    hasOutput: true,
    params: [],
  },
  event_fixed_update: {
    type: 'event_fixed_update',
    label: 'On Fixed Update',
    category: 'event',
    description: 'Fires deterministically at 60 Hz during Play mode.',
    hasInput: false,
    hasOutput: true,
    params: [],
  },
  event_collision_enter: {
    type: 'event_collision_enter',
    label: 'On Collision',
    category: 'event',
    description: 'Fires on solid body collision (exposes impactSpeed).',
    hasInput: false,
    hasOutput: true,
    params: [],
  },
  event_trigger_enter: {
    type: 'event_trigger_enter',
    label: 'On Trigger Enter',
    category: 'event',
    description: 'Fires when entering a Trigger Zone (exposes zoneLabel).',
    hasInput: false,
    hasOutput: true,
    params: [],
  },
  cond_input_axis: {
    type: 'cond_input_axis',
    label: 'If Input Axis',
    category: 'condition',
    description: 'Passes when directional movement input is non-zero.',
    hasInput: true,
    hasOutput: true,
    params: [
      {
        key: 'axis',
        label: 'Axis',
        kind: 'select',
        defaultValue: 'moveX',
        options: [
          { value: 'moveX', label: 'Horizontal (moveX)' },
          { value: 'moveY', label: 'Vertical (moveY)' },
        ],
      },
    ],
  },
  cond_primary_pressed: {
    type: 'cond_primary_pressed',
    label: 'If Primary Key',
    category: 'condition',
    description: 'Passes when Space / Primary action is pressed.',
    hasInput: true,
    hasOutput: true,
    params: [],
  },
  cond_grounded: {
    type: 'cond_grounded',
    label: 'If Grounded',
    category: 'condition',
    description: 'Passes when entity rests near the floor plane.',
    hasInput: true,
    hasOutput: true,
    params: [
      { key: 'margin', label: 'Margin', kind: 'number', defaultValue: 0.14, step: 0.02, min: 0.02, max: 1 },
    ],
  },
  cond_impact_min: {
    type: 'cond_impact_min',
    label: 'If Impact ≥',
    category: 'condition',
    description: 'Passes when collision impact speed meets threshold.',
    hasInput: true,
    hasOutput: true,
    params: [
      { key: 'threshold', label: 'Min Speed', kind: 'number', defaultValue: 2.0, step: 0.25, min: 0, max: 30 },
    ],
  },
  cond_tick_interval: {
    type: 'cond_tick_interval',
    label: 'Every N Ticks',
    category: 'condition',
    description: 'Passes every N deterministic 60 Hz ticks.',
    hasInput: true,
    hasOutput: true,
    params: [
      { key: 'ticks', label: 'Interval', kind: 'number', defaultValue: 60, step: 10, min: 1, max: 600 },
    ],
  },
  cond_zone_match: {
    type: 'cond_zone_match',
    label: 'If Zone Matches',
    category: 'condition',
    description: 'Passes when trigger zone label contains text.',
    hasInput: true,
    hasOutput: true,
    params: [{ key: 'text', label: 'Contains', kind: 'text', defaultValue: 'Jump' }],
  },
  cond_branch: {
    type: 'cond_branch',
    label: 'If / Else Branch',
    category: 'condition',
    description: 'Splits execution into True and False branches using a variable or grounded test.',
    hasInput: true,
    hasOutput: true,
    isBranch: true,
    params: [
      { key: 'varName', label: 'Variable', kind: 'text', defaultValue: 'count' },
      {
        key: 'op',
        label: 'Compare',
        kind: 'select',
        defaultValue: '>=',
        options: [
          { value: '>', label: '>' },
          { value: '>=', label: '>=' },
          { value: '<', label: '<' },
          { value: '<=', label: '<=' },
          { value: '===', label: '==' },
          { value: '!==', label: '!=' },
        ],
      },
      { key: 'value', label: 'Value', kind: 'text', defaultValue: '3' },
    ],
  },
  cond_var_compare: {
    type: 'cond_var_compare',
    label: 'If Variable',
    category: 'condition',
    description: 'Checks a graph variable against a target value.',
    hasInput: true,
    hasOutput: true,
    params: [
      { key: 'varName', label: 'Variable', kind: 'text', defaultValue: 'count' },
      {
        key: 'op',
        label: 'Op',
        kind: 'select',
        defaultValue: '>=',
        options: [
          { value: '>', label: '>' },
          { value: '>=', label: '>=' },
          { value: '<', label: '<' },
          { value: '<=', label: '<=' },
          { value: '===', label: '==' },
          { value: '!==', label: '!=' },
        ],
      },
      { key: 'value', label: 'Value', kind: 'text', defaultValue: '1' },
    ],
  },
  act_set_var: {
    type: 'act_set_var',
    label: 'Set Variable',
    category: 'action',
    description: 'Assigns or increments a graph variable.',
    hasInput: true,
    hasOutput: true,
    params: [
      { key: 'varName', label: 'Variable', kind: 'text', defaultValue: 'count' },
      {
        key: 'op',
        label: 'Op',
        kind: 'select',
        defaultValue: '+=',
        options: [
          { value: '=', label: '=' },
          { value: '+=', label: '+=' },
          { value: '-=', label: '-=' },
        ],
      },
      { key: 'value', label: 'Value', kind: 'text', defaultValue: '1' },
    ],
  },
  act_add_force: {
    type: 'act_add_force',
    label: 'Add Force',
    category: 'action',
    description: 'Applies continuous force to rigidbody (optional input scaling).',
    hasInput: true,
    hasOutput: true,
    params: [
      { key: 'x', label: 'Force X', kind: 'number', defaultValue: 20, step: 1, min: -100, max: 100 },
      { key: 'y', label: 'Force Y', kind: 'number', defaultValue: 0, step: 1, min: -100, max: 100 },
      { key: 'scaleByMoveX', label: 'Scale × moveX', kind: 'boolean', defaultValue: true },
    ],
  },
  act_add_impulse: {
    type: 'act_add_impulse',
    label: 'Add Impulse',
    category: 'action',
    description: 'Applies instant velocity impulse.',
    hasInput: true,
    hasOutput: true,
    params: [
      { key: 'x', label: 'Impulse X', kind: 'number', defaultValue: 0, step: 0.5, min: -30, max: 30 },
      { key: 'y', label: 'Impulse Y', kind: 'number', defaultValue: 6, step: 0.5, min: -30, max: 30 },
    ],
  },
  act_set_velocity: {
    type: 'act_set_velocity',
    label: 'Set Velocity',
    category: 'action',
    description: 'Directly assigns linear velocity.',
    hasInput: true,
    hasOutput: true,
    params: [
      { key: 'x', label: 'Vel X', kind: 'number', defaultValue: 0, step: 0.5, min: -30, max: 30 },
      { key: 'y', label: 'Vel Y', kind: 'number', defaultValue: 4, step: 0.5, min: -30, max: 30 },
    ],
  },
  act_rotate: {
    type: 'act_rotate',
    label: 'Rotate Rate',
    category: 'action',
    description: 'Rotates transform angle continuously using dt.',
    hasInput: true,
    hasOutput: true,
    params: [
      { key: 'speed', label: 'Rad/s', kind: 'number', defaultValue: 2.5, step: 0.25, min: -20, max: 20 },
    ],
  },
  act_bob: {
    type: 'act_bob',
    label: 'Sine Bob Y',
    category: 'action',
    description: 'Oscillates transform.y gently around its start height.',
    hasInput: true,
    hasOutput: true,
    params: [
      { key: 'amplitude', label: 'Amp (m)', kind: 'number', defaultValue: 0.35, step: 0.05, min: 0, max: 3 },
      { key: 'frequency', label: 'Freq', kind: 'number', defaultValue: 3.0, step: 0.25, min: 0.2, max: 15 },
    ],
  },
  act_add_score: {
    type: 'act_add_score',
    label: 'Add Score',
    category: 'action',
    description: 'Adds points to the world score counter.',
    hasInput: true,
    hasOutput: true,
    params: [
      { key: 'points', label: 'Points', kind: 'number', defaultValue: 10, step: 5, min: -500, max: 1000 },
    ],
  },
  act_emit_burst: {
    type: 'act_emit_burst',
    label: 'Emit Particles',
    category: 'action',
    description: 'Spawns a deterministic particle burst at entity position.',
    hasInput: true,
    hasOutput: true,
    params: [
      {
        key: 'preset',
        label: 'Preset',
        kind: 'select',
        defaultValue: 'spark',
        options: [
          { value: 'spark', label: 'Spark' },
          { value: 'energy', label: 'Energy' },
          { value: 'dust', label: 'Dust' },
          { value: 'burst', label: 'Burst' },
          { value: 'snow', label: 'Snow' },
        ],
      },
      { key: 'count', label: 'Count', kind: 'number', defaultValue: 8, step: 2, min: 1, max: 40 },
    ],
  },
  act_call_subgraph: {
    type: 'act_call_subgraph',
    label: 'Run Macro Graph',
    category: 'action',
    description: 'Executes actions from another visual graph as a reusable macro.',
    hasInput: true,
    hasOutput: true,
    params: [{ key: 'targetGraphName', label: 'Graph Name', kind: 'text', defaultValue: '' }],
  },
  act_win: {
    type: 'act_win',
    label: 'Win Goal',
    category: 'action',
    description: 'Marks the current Play session as WON.',
    hasInput: true,
    hasOutput: false,
    params: [],
  },
  act_lose: {
    type: 'act_lose',
    label: 'Lose Goal',
    category: 'action',
    description: 'Marks the current Play session as LOST.',
    hasInput: true,
    hasOutput: false,
    params: [],
  },
  act_log: {
    type: 'act_log',
    label: 'Log Message',
    category: 'action',
    description: 'Writes a diagnostic line to the engine event feed.',
    hasInput: true,
    hasOutput: true,
    params: [{ key: 'text', label: 'Message', kind: 'text', defaultValue: 'Graph event fired' }],
  },
};

export const VISUAL_NODE_LIST: VisualNodeSpec[] = Object.values(VISUAL_NODE_SPECS);

export function createDefaultNodeParams(type: VisualNodeType): Record<string, VisualParamValue> {
  const spec = VISUAL_NODE_SPECS[type];
  const params: Record<string, VisualParamValue> = {};
  for (const p of spec.params) {
    params[p.key] = p.defaultValue;
  }
  return params;
}

function sanitizeIdentifier(raw: string, fallback = 'VisualBehaviour'): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_]/g, '').replace(/^[0-9]+/, '');
  return cleaned || fallback;
}

function safeNum(v: VisualParamValue | undefined, fallback: number): number {
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
}

function safeStrLiteral(v: VisualParamValue | undefined, fallback = ''): string {
  return JSON.stringify(String(v ?? fallback));
}

function safeCompareOp(raw: VisualParamValue | undefined): string {
  const s = String(raw ?? '>=');
  if (s === '>' || s === '>=' || s === '<' || s === '<=' || s === '===' || s === '!==') return s;
  if (s === '==') return '===';
  if (s === '!=') return '!==';
  return '>=';
}

function safeVarLiteral(raw: VisualParamValue | undefined, varMap: Map<string, VisualVariable>): string {
  const str = String(raw ?? '0').trim();
  const varName = sanitizeIdentifier(str, '');
  if (varName && varMap.has(varName)) return `this.${varName}`;
  if (str === 'true' || str === 'false') return str;
  const n = Number(str);
  if (str !== '' && Number.isFinite(n)) return String(n);
  return JSON.stringify(str);
}

function safeParticlePreset(v: VisualParamValue | undefined): ParticlePreset {
  const s = String(v ?? 'spark');
  if (s === 'burst' || s === 'spark' || s === 'energy' || s === 'dust' || s === 'snow') return s;
  return 'spark';
}

function buildConditionExpr(
  node: VisualNode,
  hook: EventHookName,
  varMap: Map<string, VisualVariable>
): string {
  switch (node.type) {
    case 'cond_input_axis': {
      const axis = node.params.axis === 'moveY' ? 'moveY' : 'moveX';
      return `this.input.${axis} !== 0`;
    }
    case 'cond_primary_pressed':
      return 'this.input.primaryPressed';
    case 'cond_grounded': {
      const margin = safeNum(node.params.margin, 0.14);
      return `this.transform.y <= this.rigidbody.radius + ${margin}`;
    }
    case 'cond_impact_min': {
      const th = safeNum(node.params.threshold, 2.0);
      return hook === 'onCollisionEnter' ? `impactSpeed >= ${th}` : `true`;
    }
    case 'cond_tick_interval': {
      const ticks = Math.max(1, Math.round(safeNum(node.params.ticks, 60)));
      return `this.time.tick % ${ticks} === 0`;
    }
    case 'cond_zone_match': {
      const needle = safeStrLiteral(node.params.text, 'Jump');
      return hook === 'onTriggerEnter'
        ? `zoneLabel.toLowerCase().includes(${needle}.toLowerCase())`
        : 'true';
    }
    case 'cond_branch':
    case 'cond_var_compare': {
      const varName = sanitizeIdentifier(String(node.params.varName ?? 'count'), 'count');
      const op = safeCompareOp(node.params.op);
      const rhs = safeVarLiteral(node.params.value, varMap);
      return `this.${varName} ${op} ${rhs}`;
    }
    default:
      return 'true';
  }
}

function buildActionStmt(
  node: VisualNode,
  hook: EventHookName,
  varMap: Map<string, VisualVariable>
): string {
  const dtExpr = hook === 'onFixedUpdate' ? 'dt' : 'this.time.dt';
  switch (node.type) {
    case 'act_set_var': {
      const varName = sanitizeIdentifier(String(node.params.varName ?? 'count'), 'count');
      const opRaw = String(node.params.op ?? '+=');
      const op = opRaw === '=' || opRaw === '+=' || opRaw === '-=' ? opRaw : '+=';
      const rhs = safeVarLiteral(node.params.value, varMap);
      return `this.${varName} ${op} ${rhs};`;
    }
    case 'act_add_force': {
      const fx = safeNum(node.params.x, 20);
      const fy = safeNum(node.params.y, 0);
      const scaleMoveX = Boolean(node.params.scaleByMoveX);
      const xExpr = scaleMoveX ? `this.input.moveX * ${fx}` : `${fx}`;
      return `this.rigidbody.addForce(${xExpr}, ${fy});`;
    }
    case 'act_add_impulse':
      return `this.rigidbody.addImpulse(${safeNum(node.params.x, 0)}, ${safeNum(node.params.y, 6)});`;
    case 'act_set_velocity':
      return `this.rigidbody.setVelocity(${safeNum(node.params.x, 0)}, ${safeNum(node.params.y, 4)});`;
    case 'act_rotate':
      return `this.transform.angle += ${safeNum(node.params.speed, 2.5)} * ${dtExpr};`;
    case 'act_bob': {
      const amp = safeNum(node.params.amplitude, 0.35);
      const freq = safeNum(node.params.frequency, 3.0);
      return `this.transform.y = this.__baseY + Math.sin(this.time.elapsed * ${freq}) * ${amp};`;
    }
    case 'act_add_score':
      return `this.world.addScore(${Math.round(safeNum(node.params.points, 10))});`;
    case 'act_emit_burst': {
      const preset = safeParticlePreset(node.params.preset);
      const count = Math.max(1, Math.min(40, Math.round(safeNum(node.params.count, 8))));
      return `this.world.emitBurst(this.transform.x, this.transform.y, ${count}, '${preset}');`;
    }
    case 'act_win':
      return 'this.world.win();';
    case 'act_lose':
      return 'this.world.lose();';
    case 'act_log':
      return `this.world.log(${safeStrLiteral(node.params.text, 'Graph event')});`;
    default:
      return '';
  }
}

type EventHookName =
  | 'onAwake'
  | 'onStart'
  | 'onFixedUpdate'
  | 'onCollisionEnter'
  | 'onTriggerEnter';

const EVENT_HOOK_MAP: Partial<Record<VisualNodeType, { name: EventHookName; sig: string }>> = {
  event_awake: { name: 'onAwake', sig: 'onAwake(): void' },
  event_start: { name: 'onStart', sig: 'onStart(): void' },
  event_fixed_update: { name: 'onFixedUpdate', sig: 'onFixedUpdate(dt: number): void' },
  event_collision_enter: {
    name: 'onCollisionEnter',
    sig: 'onCollisionEnter(other: ScriptEntityRef, impactSpeed: number): void',
  },
  event_trigger_enter: {
    name: 'onTriggerEnter',
    sig: 'onTriggerEnter(zoneLabel: string, zoneId: number): void',
  },
};

function hasPathCycle(edges: VisualEdge[], fromNodeId: string, toNodeId: string): boolean {
  if (fromNodeId === toNodeId) return true;
  const adj = new Map<string, string[]>();
  for (const e of edges) {
    const list = adj.get(e.fromNodeId);
    if (list) list.push(e.toNodeId);
    else adj.set(e.fromNodeId, [e.toNodeId]);
  }
  const stack = [toNodeId];
  const seen = new Set<string>();
  while (stack.length > 0) {
    const cur = stack.pop()!;
    if (cur === fromNodeId) return true;
    if (seen.has(cur)) continue;
    seen.add(cur);
    const nexts = adj.get(cur);
    if (nexts) {
      for (const n of nexts) stack.push(n);
    }
  }
  return false;
}

/**
 * Compiles a visual node graph into clean, executable C#-style `GameBehaviour` TypeScript.
 */
export function compileVisualGraphToTs(
  graph: VisualScriptGraph,
  opts: CompileVisualGraphOptions = {}
): CompiledVisualGraph {
  const className = sanitizeIdentifier(graph.className || graph.name, 'VisualBehaviour');
  const nodeMap = new Map(graph.nodes.map((n) => [n.id, n]));
  const outgoing = new Map<string, Array<{ target: VisualNode; branch: VisualEdgeBranch }>>();
  const warnings: string[] = [];
  const varMap = new Map<string, VisualVariable>();
  const pulse = Boolean(opts.instrumentPulses);

  for (const v of graph.variables ?? []) {
    const name = sanitizeIdentifier(v.name, '');
    if (!name) continue;
    varMap.set(name, { ...v, name });
  }

  // Auto-declare variables referenced by var nodes if not explicitly listed
  for (const n of graph.nodes) {
    if (n.type === 'act_set_var' || n.type === 'cond_var_compare' || n.type === 'cond_branch') {
      const name = sanitizeIdentifier(String(n.params.varName ?? ''), '');
      if (name && !varMap.has(name)) {
        varMap.set(name, { id: `auto_${name}`, name, kind: 'number', initialValue: 0 });
      }
    }
  }

  for (const edge of graph.edges) {
    const target = nodeMap.get(edge.toNodeId);
    if (!target || !nodeMap.has(edge.fromNodeId)) continue;
    const entry = { target, branch: edge.branch ?? 'next' };
    const list = outgoing.get(edge.fromNodeId);
    if (list) list.push(entry);
    else outgoing.set(edge.fromNodeId, [entry]);
  }

  // Deterministic execution order: top-to-bottom canvas position, then node ID
  for (const list of outgoing.values()) {
    list.sort((a, b) =>
      a.target.y !== b.target.y ? a.target.y - b.target.y : a.target.id.localeCompare(b.target.id)
    );
  }

  const reachable = new Set<string>();
  const hookBodies = new Map<EventHookName, string[]>();
  const hookSigs = new Map<EventHookName, string>();
  let usesBob = false;

  const macroMap = new Map<string, VisualScriptGraph>();
  for (const g of opts.allGraphs ?? []) {
    if (g.id !== graph.id) macroMap.set(g.name.toLowerCase(), g);
  }

  const emitNode = (
    node: VisualNode,
    hook: EventHookName,
    indent: string,
    lines: string[],
    activeStack: Set<string>
  ): void => {
    if (activeStack.has(node.id)) {
      warnings.push(`Skipped cyclic link touching node ${node.id}.`);
      return;
    }
    reachable.add(node.id);
    activeStack.add(node.id);

    const spec = VISUAL_NODE_SPECS[node.type];
    const children = outgoing.get(node.id) ?? [];

    if (spec.isBranch) {
      const expr = buildConditionExpr(node, hook, varMap);
      const trueKids = children.filter((c) => c.branch === 'true' || c.branch === 'next');
      const falseKids = children.filter((c) => c.branch === 'false');
      if (pulse) lines.push(`${indent}this.world.__pulseNode?.(${JSON.stringify(node.id)});`);
      lines.push(`${indent}if (${expr}) {`);
      for (const child of trueKids) {
        emitNode(child.target, hook, `${indent}  `, lines, activeStack);
      }
      if (falseKids.length > 0) {
        lines.push(`${indent}} else {`);
        for (const child of falseKids) {
          emitNode(child.target, hook, `${indent}  `, lines, activeStack);
        }
      }
      lines.push(`${indent}}`);
    } else if (spec.category === 'condition') {
      const expr = buildConditionExpr(node, hook, varMap);
      if (children.length === 0) {
        warnings.push(`Condition "${spec.label}" has no connected actions.`);
      } else {
        lines.push(`${indent}if (${expr}) {`);
        if (pulse) lines.push(`${indent}  this.world.__pulseNode?.(${JSON.stringify(node.id)});`);
        for (const child of children) {
          emitNode(child.target, hook, `${indent}  `, lines, activeStack);
        }
        lines.push(`${indent}}`);
      }
    } else if (spec.category === 'action') {
      if (pulse) lines.push(`${indent}this.world.__pulseNode?.(${JSON.stringify(node.id)});`);
      if (node.type === 'act_call_subgraph') {
        const targetName = String(node.params.targetGraphName ?? '').trim().toLowerCase();
        const macro = macroMap.get(targetName);
        if (macro) {
          lines.push(`${indent}// Macro: ${macro.name}`);
          for (const mn of macro.nodes) {
            if (VISUAL_NODE_SPECS[mn.type].category === 'action' && mn.type !== 'act_call_subgraph') {
              const s = buildActionStmt(mn, hook, varMap);
              if (s) lines.push(`${indent}${s}`);
            }
          }
        } else {
          warnings.push(`Macro "${node.params.targetGraphName || '(empty)'}" not found.`);
        }
      } else {
        if (node.type === 'act_bob') usesBob = true;
        const stmt = buildActionStmt(node, hook, varMap);
        if (stmt) lines.push(`${indent}${stmt}`);
      }
      for (const child of children) {
        emitNode(child.target, hook, indent, lines, activeStack);
      }
    }

    activeStack.delete(node.id);
  };

  const eventNodes = graph.nodes
    .filter((n) => VISUAL_NODE_SPECS[n.type].category === 'event')
    .sort((a, b) => (a.y !== b.y ? a.y - b.y : a.id.localeCompare(b.id)));

  for (const ev of eventNodes) {
    const meta = EVENT_HOOK_MAP[ev.type];
    if (!meta) continue;
    reachable.add(ev.id);
    const lines = hookBodies.get(meta.name) ?? [];
    hookSigs.set(meta.name, meta.sig);
    const children = outgoing.get(ev.id) ?? [];
    const stack = new Set<string>([ev.id]);
    if (pulse && children.length > 0) {
      lines.push(`    this.world.__pulseNode?.(${JSON.stringify(ev.id)});`);
    }
    for (const child of children) {
      emitNode(child.target, meta.name, '    ', lines, stack);
    }
    hookBodies.set(meta.name, lines);
  }

  if (usesBob) {
    const startLines = hookBodies.get('onStart') ?? [];
    hookSigs.set('onStart', 'onStart(): void');
    startLines.unshift('    this.__baseY = this.transform.y;');
    hookBodies.set('onStart', startLines);
  }

  const disconnected = graph.nodes.filter((n) => !reachable.has(n.id));
  if (disconnected.length > 0) {
    warnings.push(`${disconnected.length} disconnected node(s) ignored.`);
  }

  const parts: string[] = [
    `// Auto-generated from Visual Graph "${graph.name}"`,
    `export class ${className} extends GameBehaviour {`,
  ];
  if (usesBob) {
    parts.push('  private __baseY: number = 0;');
  }
  for (const v of varMap.values()) {
    const tsType = v.kind === 'boolean' ? 'boolean' : v.kind === 'string' ? 'string' : 'number';
    const lit =
      v.kind === 'boolean'
        ? Boolean(v.initialValue)
        : v.kind === 'string'
        ? JSON.stringify(String(v.initialValue ?? ''))
        : safeNum(v.initialValue, 0);
    parts.push(`  public ${v.name}: ${tsType} = ${lit};`);
  }
  if (usesBob || varMap.size > 0) parts.push('');

  const hookOrder: EventHookName[] = [
    'onAwake',
    'onStart',
    'onFixedUpdate',
    'onCollisionEnter',
    'onTriggerEnter',
  ];
  let emittedHook = false;
  for (const h of hookOrder) {
    const body = hookBodies.get(h);
    const sig = hookSigs.get(h);
    if (!body || !sig || body.length === 0) continue;
    emittedHook = true;
    parts.push(`  override ${sig} {`);
    parts.push(...body);
    parts.push('  }');
    parts.push('');
  }
  if (!emittedHook) {
    parts.push('  override onStart(): void {');
    parts.push('    // Connect Event nodes to Condition / Action nodes in the Visual Graph');
    parts.push('  }');
  }
  parts.push('}');

  return { className, source: `${parts.join('\n')}\n`, warnings };
}

export interface VisualGraphTemplate {
  id: string;
  label: string;
  description: string;
  className: string;
  variables?: VisualVariable[];
  nodes: VisualNode[];
  edges: VisualEdge[];
}

export const VISUAL_GRAPH_TEMPLATES: VisualGraphTemplate[] = [
  {
    id: 'controller',
    label: 'Controller',
    description: 'WASD force steering + grounded Space jump impulse with dust particles.',
    className: 'VisualPlayerController',
    variables: [],
    nodes: [
      { id: 'n_upd', type: 'event_fixed_update', x: 30, y: 70, params: {} },
      { id: 'n_move', type: 'cond_input_axis', x: 250, y: 20, params: { axis: 'moveX' } },
      {
        id: 'n_force',
        type: 'act_add_force',
        x: 470,
        y: 20,
        params: { x: 22, y: 0, scaleByMoveX: true },
      },
      { id: 'n_key', type: 'cond_primary_pressed', x: 250, y: 140, params: {} },
      { id: 'n_gnd', type: 'cond_grounded', x: 470, y: 140, params: { margin: 0.14 } },
      { id: 'n_jmp', type: 'act_add_impulse', x: 690, y: 110, params: { x: 0, y: 6.2 } },
      { id: 'n_fx', type: 'act_emit_burst', x: 690, y: 220, params: { preset: 'dust', count: 6 } },
    ],
    edges: [
      { id: 'e1', fromNodeId: 'n_upd', toNodeId: 'n_move' },
      { id: 'e2', fromNodeId: 'n_move', toNodeId: 'n_force' },
      { id: 'e3', fromNodeId: 'n_upd', toNodeId: 'n_key' },
      { id: 'e4', fromNodeId: 'n_key', toNodeId: 'n_gnd' },
      { id: 'e5', fromNodeId: 'n_gnd', toNodeId: 'n_jmp' },
      { id: 'e6', fromNodeId: 'n_jmp', toNodeId: 'n_fx' },
    ],
  },
  {
    id: 'scorer',
    label: 'Scorer',
    description: 'Counts hits with a variable and branches to Win after 3 heavy impacts.',
    className: 'VisualImpactScorer',
    variables: [{ id: 'v_hits', name: 'hits', kind: 'number', initialValue: 0 }],
    nodes: [
      { id: 'n_col', type: 'event_collision_enter', x: 30, y: 80, params: {} },
      { id: 'n_imp', type: 'cond_impact_min', x: 240, y: 80, params: { threshold: 2.0 } },
      { id: 'n_inc', type: 'act_set_var', x: 450, y: 30, params: { varName: 'hits', op: '+=', value: '1' } },
      { id: 'n_pts', type: 'act_add_score', x: 450, y: 140, params: { points: 15 } },
      {
        id: 'n_br',
        type: 'cond_branch',
        x: 660,
        y: 80,
        params: { varName: 'hits', op: '>=', value: '3' },
      },
      { id: 'n_win', type: 'act_win', x: 880, y: 20, params: {} },
      { id: 'n_spk', type: 'act_emit_burst', x: 880, y: 140, params: { preset: 'spark', count: 8 } },
    ],
    edges: [
      { id: 'e1', fromNodeId: 'n_col', toNodeId: 'n_imp' },
      { id: 'e2', fromNodeId: 'n_imp', toNodeId: 'n_inc' },
      { id: 'e3', fromNodeId: 'n_inc', toNodeId: 'n_pts' },
      { id: 'e4', fromNodeId: 'n_pts', toNodeId: 'n_br' },
      { id: 'e5', fromNodeId: 'n_br', toNodeId: 'n_win', branch: 'true' },
      { id: 'e6', fromNodeId: 'n_br', toNodeId: 'n_spk', branch: 'false' },
    ],
  },
  {
    id: 'spinner',
    label: 'Spinner',
    description: 'Rotates and gently bobs an object every physics tick.',
    className: 'VisualSpinner',
    variables: [],
    nodes: [
      { id: 'n_upd', type: 'event_fixed_update', x: 40, y: 80, params: {} },
      { id: 'n_rot', type: 'act_rotate', x: 280, y: 20, params: { speed: 2.6 } },
      { id: 'n_bob', type: 'act_bob', x: 280, y: 135, params: { amplitude: 0.35, frequency: 3.0 } },
    ],
    edges: [
      { id: 'e1', fromNodeId: 'n_upd', toNodeId: 'n_rot' },
      { id: 'e2', fromNodeId: 'n_upd', toNodeId: 'n_bob' },
    ],
  },
  {
    id: 'goal',
    label: 'Goal',
    description: 'Completes the level when entering a matching trigger zone.',
    className: 'VisualGoalTrigger',
    variables: [],
    nodes: [
      { id: 'n_trg', type: 'event_trigger_enter', x: 40, y: 80, params: {} },
      { id: 'n_zn', type: 'cond_zone_match', x: 260, y: 80, params: { text: 'Jump' } },
      { id: 'n_pts', type: 'act_add_score', x: 490, y: 40, params: { points: 100 } },
      { id: 'n_win', type: 'act_win', x: 700, y: 40, params: {} },
    ],
    edges: [
      { id: 'e1', fromNodeId: 'n_trg', toNodeId: 'n_zn' },
      { id: 'e2', fromNodeId: 'n_zn', toNodeId: 'n_pts' },
      { id: 'e3', fromNodeId: 'n_pts', toNodeId: 'n_win' },
    ],
  },
];

function cloneGraph(g: VisualScriptGraph): VisualScriptGraph {
  return {
    ...g,
    variables: (g.variables ?? []).map((v) => ({ ...v })),
    nodes: g.nodes.map((n) => ({ ...n, params: { ...n.params } })),
    edges: g.edges.map((e) => ({ ...e })),
  };
}

export class VisualGraphSystem {
  private graphs = new Map<string, VisualScriptGraph>();
  private undoStacks = new Map<string, VisualScriptGraph[]>();
  private redoStacks = new Map<string, VisualScriptGraph[]>();
  private seq = 1;

  get count(): number {
    return this.graphs.size;
  }

  private pushHistory(graphId: string): void {
    const g = this.graphs.get(graphId);
    if (!g) return;
    const stack = this.undoStacks.get(graphId) ?? [];
    stack.push(cloneGraph(g));
    if (stack.length > 30) stack.shift();
    this.undoStacks.set(graphId, stack);
    this.redoStacks.set(graphId, []);
  }

  canUndo(graphId: string): boolean {
    return (this.undoStacks.get(graphId)?.length ?? 0) > 0;
  }

  canRedo(graphId: string): boolean {
    return (this.redoStacks.get(graphId)?.length ?? 0) > 0;
  }

  undo(graphId: string): boolean {
    const stack = this.undoStacks.get(graphId);
    const current = this.graphs.get(graphId);
    if (!stack || stack.length === 0 || !current) return false;
    const redo = this.redoStacks.get(graphId) ?? [];
    redo.push(cloneGraph(current));
    this.redoStacks.set(graphId, redo);
    this.graphs.set(graphId, cloneGraph(stack.pop()!));
    return true;
  }

  redo(graphId: string): boolean {
    const redo = this.redoStacks.get(graphId);
    const current = this.graphs.get(graphId);
    if (!redo || redo.length === 0 || !current) return false;
    const stack = this.undoStacks.get(graphId) ?? [];
    stack.push(cloneGraph(current));
    this.undoStacks.set(graphId, stack);
    this.graphs.set(graphId, cloneGraph(redo.pop()!));
    return true;
  }

  list(): VisualScriptGraph[] {
    return Array.from(this.graphs.values())
      .sort((a, b) => a.name.localeCompare(b.name))
      .map(cloneGraph);
  }

  get(id: string): VisualScriptGraph | undefined {
    const g = this.graphs.get(id);
    return g ? cloneGraph(g) : undefined;
  }

  createFromTemplate(templateId: string, customName?: string): VisualScriptGraph {
    const tpl = VISUAL_GRAPH_TEMPLATES.find((t) => t.id === templateId) ?? VISUAL_GRAPH_TEMPLATES[0];
    const id = `vg_${this.seq++}`;
    const suffix = this.graphs.size + 1;
    const className = sanitizeIdentifier(`${tpl.className}${suffix > 1 ? suffix : ''}`, `Graph${suffix}`);
    const graph: VisualScriptGraph = {
      id,
      name: customName?.trim() || `${tpl.label} Graph`,
      className,
      variables: (tpl.variables ?? []).map((v) => ({ ...v })),
      nodes: tpl.nodes.map((n) => ({ ...n, params: { ...n.params } })),
      edges: tpl.edges.map((e) => ({ ...e })),
      updatedAt: Date.now(),
    };
    this.graphs.set(id, graph);
    return cloneGraph(graph);
  }

  linkScriptId(graphId: string, scriptId: string): void {
    const g = this.graphs.get(graphId);
    if (g) g.scriptId = scriptId;
  }

  addVariable(graphId: string, name: string, kind: VisualVariable['kind'], initialValue: VisualParamValue): VisualVariable | null {
    const g = this.graphs.get(graphId);
    if (!g) return null;
    const clean = sanitizeIdentifier(name, '');
    if (!clean) return null;
    this.pushHistory(graphId);
    if (!g.variables) g.variables = [];
    const existing = g.variables.find((v) => v.name === clean);
    if (existing) {
      existing.kind = kind;
      existing.initialValue = initialValue;
      return { ...existing };
    }
    const v: VisualVariable = { id: `v_${this.seq++}`, name: clean, kind, initialValue };
    g.variables.push(v);
    g.updatedAt = Date.now();
    return { ...v };
  }

  removeVariable(graphId: string, varId: string): void {
    const g = this.graphs.get(graphId);
    if (!g || !g.variables) return;
    this.pushHistory(graphId);
    g.variables = g.variables.filter((v) => v.id !== varId);
    g.updatedAt = Date.now();
  }

  rename(graphId: string, name: string): void {
    const g = this.graphs.get(graphId);
    if (!g || !name.trim()) return;
    this.pushHistory(graphId);
    g.name = name.trim().slice(0, 48);
    g.className = sanitizeIdentifier(g.name, g.className);
    g.updatedAt = Date.now();
  }

  delete(graphId: string): boolean {
    this.undoStacks.delete(graphId);
    this.redoStacks.delete(graphId);
    return this.graphs.delete(graphId);
  }

  addNode(graphId: string, type: VisualNodeType, x = 220, y = 100): VisualNode | null {
    const g = this.graphs.get(graphId);
    if (!g) return null;
    this.pushHistory(graphId);
    const node: VisualNode = {
      id: `n_${this.seq++}`,
      type,
      x: Math.round(x),
      y: Math.round(y),
      params: createDefaultNodeParams(type),
    };
    g.nodes.push(node);
    g.updatedAt = Date.now();
    return { ...node, params: { ...node.params } };
  }

  moveNode(graphId: string, nodeId: string, x: number, y: number): void {
    const g = this.graphs.get(graphId);
    const n = g?.nodes.find((item) => item.id === nodeId);
    if (!n || !Number.isFinite(x) || !Number.isFinite(y)) return;
    n.x = Math.round(x);
    n.y = Math.round(y);
  }

  snapshotForDrag(graphId: string): void {
    this.pushHistory(graphId);
  }

  updateNodeParam(graphId: string, nodeId: string, key: string, value: VisualParamValue): void {
    const g = this.graphs.get(graphId);
    const n = g?.nodes.find((item) => item.id === nodeId);
    if (!n) return;
    n.params[key] = value;
    g!.updatedAt = Date.now();
  }

  removeNode(graphId: string, nodeId: string): boolean {
    const g = this.graphs.get(graphId);
    if (!g) return false;
    this.pushHistory(graphId);
    const before = g.nodes.length;
    g.nodes = g.nodes.filter((n) => n.id !== nodeId);
    g.edges = g.edges.filter((e) => e.fromNodeId !== nodeId && e.toNodeId !== nodeId);
    g.updatedAt = Date.now();
    return g.nodes.length < before;
  }

  removeNodes(graphId: string, nodeIds: string[]): number {
    const g = this.graphs.get(graphId);
    if (!g || nodeIds.length === 0) return 0;
    this.pushHistory(graphId);
    const set = new Set(nodeIds);
    const before = g.nodes.length;
    g.nodes = g.nodes.filter((n) => !set.has(n.id));
    g.edges = g.edges.filter((e) => !set.has(e.fromNodeId) && !set.has(e.toNodeId));
    g.updatedAt = Date.now();
    return before - g.nodes.length;
  }

  connect(
    graphId: string,
    fromNodeId: string,
    toNodeId: string,
    branch: VisualEdgeBranch = 'next'
  ): { ok: true; edge: VisualEdge } | { ok: false; error: string } {
    const g = this.graphs.get(graphId);
    if (!g) return { ok: false, error: 'Graph not found.' };
    const from = g.nodes.find((n) => n.id === fromNodeId);
    const to = g.nodes.find((n) => n.id === toNodeId);
    if (!from || !to) return { ok: false, error: 'Both nodes must exist.' };
    if (!VISUAL_NODE_SPECS[from.type].hasOutput) {
      return { ok: false, error: `"${VISUAL_NODE_SPECS[from.type].label}" has no execution output.` };
    }
    if (!VISUAL_NODE_SPECS[to.type].hasInput) {
      return { ok: false, error: `"${VISUAL_NODE_SPECS[to.type].label}" is an event root and cannot take input.` };
    }
    if (
      g.edges.some(
        (e) =>
          e.fromNodeId === fromNodeId &&
          e.toNodeId === toNodeId &&
          (e.branch ?? 'next') === branch
      )
    ) {
      return { ok: false, error: 'Connection already exists.' };
    }
    if (hasPathCycle(g.edges, fromNodeId, toNodeId)) {
      return { ok: false, error: 'Connection blocked: would create an execution cycle.' };
    }
    this.pushHistory(graphId);
    const edge: VisualEdge = {
      id: `e_${this.seq++}`,
      fromNodeId,
      toNodeId,
      branch,
    };
    g.edges.push(edge);
    g.updatedAt = Date.now();
    return { ok: true, edge: { ...edge } };
  }

  disconnect(graphId: string, edgeId: string): boolean {
    const g = this.graphs.get(graphId);
    if (!g) return false;
    this.pushHistory(graphId);
    const before = g.edges.length;
    g.edges = g.edges.filter((e) => e.id !== edgeId);
    g.updatedAt = Date.now();
    return g.edges.length < before;
  }

  compile(graphId: string, opts?: Omit<CompileVisualGraphOptions, 'allGraphs'>): CompiledVisualGraph | null {
    const g = this.graphs.get(graphId);
    if (!g) return null;
    return compileVisualGraphToTs(g, {
      ...opts,
      allGraphs: Array.from(this.graphs.values()),
    });
  }

  clear(): void {
    this.graphs.clear();
    this.undoStacks.clear();
    this.redoStacks.clear();
  }

  serialize(): VisualScriptGraph[] {
    return this.list();
  }

  restore(list?: VisualScriptGraph[]): void {
    this.graphs.clear();
    this.undoStacks.clear();
    this.redoStacks.clear();
    if (!Array.isArray(list)) return;
    for (const item of list) {
      if (!item || typeof item.id !== 'string' || !Array.isArray(item.nodes)) continue;
      this.graphs.set(item.id, {
        id: item.id,
        name: typeof item.name === 'string' && item.name.trim() ? item.name : 'Visual Graph',
        className: sanitizeIdentifier(item.className || item.name || 'VisualBehaviour'),
        scriptId: typeof item.scriptId === 'string' ? item.scriptId : undefined,
        variables: Array.isArray(item.variables)
          ? item.variables
              .filter((v) => v && typeof v.name === 'string')
              .map((v) => ({
                id: typeof v.id === 'string' ? v.id : `v_${this.seq++}`,
                name: sanitizeIdentifier(v.name, 'var1'),
                kind: v.kind === 'boolean' || v.kind === 'string' ? v.kind : 'number',
                initialValue: v.initialValue ?? 0,
              }))
          : [],
        nodes: item.nodes
          .filter((n) => n && typeof n.id === 'string' && n.type in VISUAL_NODE_SPECS)
          .map((n) => ({
            id: n.id,
            type: n.type,
            x: Number.isFinite(n.x) ? n.x : 40,
            y: Number.isFinite(n.y) ? n.y : 40,
            params: { ...createDefaultNodeParams(n.type), ...(n.params ?? {}) },
          })),
        edges: Array.isArray(item.edges)
          ? item.edges
              .filter(
                (e) =>
                  e &&
                  typeof e.id === 'string' &&
                  typeof e.fromNodeId === 'string' &&
                  typeof e.toNodeId === 'string'
              )
              .map((e) => ({
                id: e.id,
                fromNodeId: e.fromNodeId,
                toNodeId: e.toNodeId,
                branch: e.branch === 'true' || e.branch === 'false' ? e.branch : 'next',
              }))
          : [],
        updatedAt: typeof item.updatedAt === 'number' ? item.updatedAt : Date.now(),
      });
    }
  }
}
