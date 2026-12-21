/**
 * Core data model. Units are metres, the world is Z-up, and all geometry is stored in
 * world coordinates so that clash checks, quantities and exports work on the same numbers.
 */

export type Vec3 = [number, number, number]

export type Category =
  | 'wall'
  | 'slab'
  | 'column'
  | 'beam'
  | 'pipe'
  | 'duct'
  | 'tray'
  | 'equipment'
  | 'generic'

export const CATEGORIES: Category[] = [
  'wall',
  'slab',
  'column',
  'beam',
  'pipe',
  'duct',
  'tray',
  'equipment',
  'generic'
]

/** Disciplines decide default clash tests and which elements the fixer may move. */
export type Discipline = 'structure' | 'architecture' | 'mep' | 'other'

export const DISCIPLINE: Record<Category, Discipline> = {
  wall: 'architecture',
  slab: 'structure',
  column: 'structure',
  beam: 'structure',
  pipe: 'mep',
  duct: 'mep',
  tray: 'mep',
  equipment: 'mep',
  generic: 'other'
}

export type Profile =
  | { kind: 'rect'; width: number; height: number }
  | { kind: 'circle'; diameter: number }

/**
 * Parametric geometry kinds.
 * - sweep: a profile swept along a straight segment (walls, beams, pipes, ducts, trays).
 *   `anchor: 'bottom'` puts the segment at the bottom face (walls); 'center' on the axis.
 * - box: axis-aligned in plan except for `rotZ` (radians), origin at the bottom centre.
 * - cylinder: vertical cylinder, origin at the bottom centre.
 * - mesh: triangulated geometry (imported IFC elements), moved rigidly with `offset`.
 */
export type Geometry =
  | { kind: 'sweep'; start: Vec3; end: Vec3; profile: Profile; anchor: 'center' | 'bottom' }
  | { kind: 'box'; origin: Vec3; size: Vec3; rotZ: number }
  | { kind: 'cylinder'; origin: Vec3; diameter: number; height: number }
  | { kind: 'mesh'; positions: number[]; indices: number[]; offset: Vec3 }

export interface Element {
  id: string
  /** Human-readable tag shown to engineers, e.g. P-104. Never translated. */
  tag: string
  name: string
  category: Category
  /** Building system, e.g. "Chilled water", "Supply air", "Drainage". */
  system: string
  level: string
  material: string
  geometry: Geometry
  /** Optional display colour override (#rrggbb). */
  color?: string
  hidden?: boolean
  locked?: boolean
  /** Source information for imported elements (IFC GlobalId, IFC class). */
  source?: { format: 'ifc'; globalId?: string; ifcClass?: string; file?: string }
  /** Free-form properties shown in the inspector. */
  props?: Record<string, string | number>
}

export interface Level {
  id: string
  name: string
  /** Elevation of the finished floor in metres. */
  elevation: number
}

export interface ProjectInfo {
  name: string
  number: string
  client: string
  currency: Currency
  author: string
}

export type Currency = 'AED' | 'SAR' | 'QAR' | 'USD'

export interface ProjectDoc {
  version: 1
  info: ProjectInfo
  levels: Level[]
  elements: Element[]
  rateCard: RateCard
  rules: ClashRules
  /** Decisions and changes, kept with the project for the audit trail. */
  audit: AuditEntry[]
  /** Clash statuses set by people (ignored), keyed by clash id. */
  clashStatus: Record<string, ClashStatus>
}

// ---------- Clash detection ----------

export type ClashType = 'hard' | 'clearance'
export type ClashStatus = 'open' | 'resolved' | 'ignored'

export interface Clash {
  id: string
  aId: string
  bId: string
  type: ClashType
  /** Approximate location of the conflict (world). */
  point: Vec3
  /** For clearance clashes: actual gap in metres; 0 for hard clashes. */
  distance: number
  /** Required clearance for this pair in metres. */
  required: number
  status: ClashStatus
  groupId?: string
}

export interface ClashGroup {
  id: string
  clashIds: string[]
  /** Element that most of the group's clashes share (if any). */
  hubId?: string
  title: string
  cause: string
}

export interface ClashTest {
  id: string
  name: string
  a: Discipline[]
  b: Discipline[]
  /** Required clearance in metres; 0 means hard clashes only. */
  clearance: number
  enabled: boolean
}

export interface ClashRules {
  tests: ClashTest[]
  /** Hard clashes shallower than this are treated as touching (metres). */
  tolerance: number
}

// ---------- Propose / verify / decide ----------

/** The fixed set of edits the AI (or the rule-based proposer) may ask for. */
export type Edit =
  | { op: 'move'; elementId: string; delta: Vec3 }
  | { op: 'resize'; elementId: string; profile: Profile }
  | { op: 'reroute'; elementId: string; around: string; offset: Vec3 }

export type ProposalSource = 'rules' | 'ai'

export interface Proposal {
  id: string
  groupId: string
  source: ProposalSource
  summary: string
  rationale: string
  edits: Edit[]
}

export interface VerifiedProposal extends Proposal {
  passed: boolean
  /** Reasons the proposal failed verification (empty when it passed). */
  failures: string[]
  /** Clashes in the group the proposal resolves. */
  resolves: number
  changedElements: number
  costDelta: { low: number; high: number }
  quantityDelta: QuantityLine[]
}

export type DecisionKind = 'accepted' | 'rejected'

export interface AuditEntry {
  id: string
  time: string
  user: string
  action: string
  detail: string
  reason?: string
  costDelta?: { low: number; high: number }
}

// ---------- Quantities & cost ----------

export type Unit = 'm' | 'm2' | 'm3' | 'nr'

export interface RateItem {
  code: string
  description: string
  category: Category
  /** Optional matchers. A missing matcher matches anything. */
  material?: string
  /** Size key, e.g. "DN100" for pipes or "600x400" for ducts. */
  size?: string
  unit: Unit
  rateLow: number
  rateHigh: number
}

export interface RateCard {
  name: string
  currency: Currency
  items: RateItem[]
}

export interface QuantityLine {
  key: string
  category: Category
  description: string
  size: string
  material: string
  unit: Unit
  quantity: number
  rateCode?: string
  costLow?: number
  costHigh?: number
  elementIds: string[]
}

export interface QuantityReport {
  lines: QuantityLine[]
  totalLow: number
  totalHigh: number
  /** Lines the rate card does not cover; listed, never guessed. */
  gaps: QuantityLine[]
  currency: Currency
}
