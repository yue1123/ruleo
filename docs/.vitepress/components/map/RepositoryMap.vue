<script setup lang="ts">
import IconSearch from '~icons/tabler/search'
import { ref, watch, computed, nextTick, onMounted, shallowRef, onBeforeUnmount } from 'vue'

import type { Box } from './sizes'
import type { Bounds } from './layout'
import type { Grabbed } from './pan-zoom'
import type { Link, RouteEnd } from './routing'
import type { MapData, ProjectId } from './types'

import MapNode from './MapNode.vue'
import MapPanel from './MapPanel.vue'
import { searchNodes } from './search'
import { LIST_QUERY } from './pan-zoom'
import { isFileTree } from './file-tree'
import { usePositions } from './positions'
import MapViewport from './MapViewport.vue'
import { mapScene, projectScene } from './scene'
import { useHover, useAnimatedBoxes } from './motion'
import FilterChips from '../rule-explorer/FilterChips.vue'
import { boundsOf, canToggle, placeEntries } from './layout'
import { useQueryParameter } from '../packages/query-parameter'
import { filePanels, routeEdges, branchLines, TREE_LINES_WIDTH } from './routing'

const props = defineProps<{
  /** 构建时由 map.data.ts 生成的数据 */
  data: MapData
}>()

// ---- 状态：视图、选中的节点、路线、搜索词都写进地址栏，链接可以直接发给别人 ----

const DEFAULT_VIEW = 'all'

const viewId = ref(DEFAULT_VIEW)
/** 「完整项目」里看哪一个 */
const projectId = ref<ProjectId>('vue')
const selectedId = ref('')
const tourId = ref('')
const query = ref('')
const step = ref(0)
/** 鼠标停在上面、或键盘走到的节点：临时显示它的关系，不改详情 */
const { hoveredId, hover } = useHover()

useQueryParameter('view', viewId, DEFAULT_VIEW, (raw): raw is string =>
  props.data.views.some((view) => view.id === raw),
)
useQueryParameter('project', projectId, 'vue', (raw): raw is ProjectId =>
  props.data.projects.some((project) => project.id === raw),
)
// 不在当前画面里的节点会当作没选，见 selected
useQueryParameter('node', selectedId, '')
useQueryParameter('tour', tourId, '', (raw): raw is string =>
  props.data.tours.some((tour) => tour.id === raw),
)

const view = computed(
  () => props.data.views.find((item) => item.id === viewId.value) ?? props.data.views[0]!,
)
const viewOptions = computed(() =>
  props.data.views.map((item) => ({ value: item.id, label: item.label })),
)
const projectOptions = computed(() =>
  props.data.projects.map((item) => ({ value: item.id, label: item.label })),
)
/** 不在看项目时是 undefined */
const project = computed(() =>
  view.value.isProject
    ? props.data.projects.find((item) => item.id === projectId.value)
    : undefined,
)
const scene = computed(() => (project.value ? projectScene(project.value) : mapScene(props.data)))
const nodesById = computed(() => new Map(scene.value.nodes.map((node) => [node.id, node])))
const selected = computed(() => nodesById.value.get(selectedId.value))
const tour = computed(() => props.data.tours.find((item) => item.id === tourId.value))

/** 没在搜索时是 undefined */
const matches = computed(() => searchNodes(scene.value.nodes, query.value))

/** 右侧有要看的内容；没有时显示说明 */
const hasPanelContent = computed(
  () => tour.value !== undefined || selected.value !== undefined || matches.value !== undefined,
)

const isFull = ref(false)

/** 没选东西时显示的说明：路线、图例和操作方法。屏幕窄时一开始收着，免得挡住图 */
const isGuideOpen = ref(true)
onMounted(() => {
  isGuideOpen.value = !matchMedia('(max-width: 1279px)').matches
})

// ---- 树：哪些分组展开着、每个节点排在哪 ----

const entries = computed(() => scene.value.entries)

function initialOpened(): Set<string> {
  return new Set(scene.value.initialOpened)
}

const opened = ref(initialOpened())
const { offsets, isChanged, lastMoved, moveBy, save, reset } = usePositions((id) =>
  entries.value.has(id),
)

function isOpen(id: string): boolean {
  return opened.value.has(id) && (entries.value.get(id)?.item.children.length ?? 0) > 0
}

/** 和拖动的偏移分开算：拖动时不用重新排版 */
const layoutBoxes = computed(() => scene.value.layout(isOpen))
const placed = computed(() => placeEntries(entries.value, layoutBoxes.value, offsets.value, isOpen))
/** 拖动时要跟手，不做动画 */
const isMoving = ref(false)
const boxes = useAnimatedBoxes(placed, () => isMoving.value)

/** 节点在图上是哪一项；不在这张图上时原样返回，后面按找不到处理 */
function itemIdOf(node: string): string {
  return scene.value.itemIds.get(node) ?? node
}

/** 节点画在哪一项上；收在没展开的分组里时，由看得见的那一层上级代表它 */
function visibleId(node: string): string {
  const id = itemIdOf(node)
  if (placed.value.has(id)) return id
  return entries.value.get(id)?.ancestors.findLast((ancestor) => placed.value.has(ancestor)) ?? id
}

function isWithin(id: string, ancestor: string | undefined): boolean {
  return ancestor !== undefined && entries.value.get(id)?.ancestors.includes(ancestor) === true
}

// ---- 当前该画哪些关系、突出哪些节点 ----

interface Focus {
  edges: Link[]
  /** 要突出的节点；undefined 表示都正常显示 */
  nodes: Set<string> | undefined
  /** 正在看哪个节点的关系，是图上那一项的 id */
  center?: string
}

function focusOn(id: string): Focus {
  const edges = scene.value.edgesOf(id)
  return {
    edges,
    nodes: new Set([id, ...edges.flatMap((edge) => [edge.from, edge.to])]),
    center: itemIdOf(id),
  }
}

/** 思维导图里，视图画的线到项目为止；展开了哪个项目，才画到它的每个文件上 */
function isInClosedProject(id: string): boolean {
  const treeId = entries.value.get(itemIdOf(id))?.treeId
  return treeId !== undefined && !opened.value.has(treeId)
}

/** 图上的一项属于哪个项目；不是项目里的文件时是 undefined */
function nodeProject(itemId: string): ProjectId | undefined {
  return nodesById.value.get(entries.value.get(itemId)?.item.node ?? '')?.project
}

/** 路线上每个节点是第几站，从 1 开始 */
const tourOrder = computed(
  () => new Map((tour.value?.steps ?? []).map((item, index) => [item.node, index + 1])),
)

/** 走路线时画的是先后顺序，不是节点之间的关系 */
const tourEdges = computed<Link[]>(() => {
  const steps = tour.value?.steps ?? []
  return steps.slice(1).map((item, index) => ({
    from: steps[index]!.node,
    to: item.node,
  }))
})

/** 选中了一个项目或它的文件时，鼠标放到这个项目的哪个文件上，就先看哪个文件，移开再恢复 */
const isBrowsingFiles = computed(() => {
  const hovered = nodesById.value.get(hoveredId.value)
  const isRow = entries.value.get(itemIdOf(hoveredId.value))?.rowDepth !== undefined
  return isRow && hovered !== undefined && hovered.project === selected.value?.project
})

const focus = computed<Focus>(() => {
  if (tour.value) return { edges: tourEdges.value, nodes: new Set(tourOrder.value.keys()) }
  if (selected.value && !isBrowsingFiles.value) return focusOn(selected.value.id)
  if (hoveredId.value) return focusOn(hoveredId.value)
  if (matches.value) return { edges: [], nodes: new Set(matches.value.map((node) => node.id)) }
  const { kinds } = view.value
  if (!kinds) return { edges: [], nodes: undefined }
  const edges = scene.value.edges.filter(
    (edge) =>
      kinds.includes(edge.kind) && !isInClosedProject(edge.from) && !isInClosedProject(edge.to),
  )
  // 项目里每个文件都要看得清，只画线，不淡掉别的
  if (project.value) return { edges, nodes: undefined }
  return { edges, nodes: new Set(edges.flatMap((edge) => [edge.from, edge.to])) }
})

/** 路线当前这一站，或选中的节点 */
const currentId = computed(() => tour.value?.steps[step.value]?.node ?? selected.value?.id ?? '')
const currentItemId = computed(() => itemIdOf(currentId.value))
/** 按图上的项记的站号 */
const itemOrder = computed(
  () => new Map(Array.from(tourOrder.value, ([id, order]) => [itemIdOf(id), order])),
)

/** 要突出的节点里看得见的；收起来的换成它的上级 */
const litIds = computed(
  () => focus.value.nodes && new Set(Array.from(focus.value.nodes, (id) => visibleId(id))),
)

/** 从中心到这些节点一路上的上级：节点和分支线都不淡下去，才看得出它们属于哪个分组 */
const litPath = computed(
  () =>
    litIds.value &&
    new Set(
      Array.from(litIds.value, (id) => [id, ...(entries.value.get(id)?.ancestors ?? [])]).flat(),
    ),
)

/** 节点和接到它的分支线一起淡。正在看的节点里面的东西是它的内容，不淡下去 */
function isDimmed(id: string): boolean {
  return litPath.value !== undefined && !litPath.value.has(id) && !isWithin(id, focus.value.center)
}

/** 描边只给有直接关系的、搜索到的：路上的上级不描，两者才分得清 */
function isLit(id: string): boolean {
  const isOutlined = focus.value.center !== undefined || matches.value !== undefined
  return isOutlined && litIds.value?.has(id) === true
}

/** 走路线时，还没走到的一段用灰色 */
function isStrongEdge(edge: Link): boolean {
  return tour.value === undefined || (itemOrder.value.get(edge.to) ?? 0) <= step.value + 1
}

// ---- 操作 ----

function select(id: string): void {
  const isSame = selectedId.value === id && !tour.value
  tourId.value = ''
  hoveredId.value = ''
  selectedId.value = isSame ? '' : id
}

function startTour(id: string): void {
  selectedId.value = ''
  query.value = ''
  tourId.value = id
  // 路线走的是思维导图上的节点
  if (project.value) viewId.value = DEFAULT_VIEW
}

function close(): void {
  tourId.value = ''
  selectedId.value = ''
}

function changeView(id: string): void {
  close()
  query.value = ''
  viewId.value = id
}

/** 选中的文件另一个项目里也有时，接着看那一个 */
function changeProject(id: ProjectId): void {
  query.value = ''
  if (selected.value?.project) selectedId.value = `${id}:${selectedId.value.split(':', 2)[1]}`
  projectId.value = id
}

/** 从思维导图里的项目过来，单独看它 */
function openProject(id: ProjectId): void {
  projectId.value = id
  changeView(props.data.views.find((item) => item.isProject)?.id ?? DEFAULT_VIEW)
}

function goTo(index: number): void {
  const last = (tour.value?.steps.length ?? 1) - 1
  step.value = Math.min(Math.max(index, 0), last)
}

function selectFirstMatch(): void {
  const first = matches.value?.[0]
  if (first) select(first.id)
}

function itemAt(event: Event): string {
  const target = event.target instanceof Element ? event.target : undefined
  return target?.closest<HTMLElement>('[data-item]')?.dataset.item ?? ''
}

/** 清单里的一项没有自己的详情，算它所在的节点；分支下的分组返回空 */
function nodeOf(id: string): string {
  const entry = entries.value.get(id)
  if (!entry) return ''
  if (entry.item.node !== undefined) return entry.item.node
  if (entry.item.children.some((child) => child.node !== undefined)) return ''
  return entry.ancestors.findLast((key) => entries.value.get(key)?.item.node !== undefined) ?? ''
}

const pointer = { x: 0, y: 0 }

function onPointerMove(event: PointerEvent): void {
  pointer.x = event.clientX
  pointer.y = event.clientY
}

/**
 * 触屏上点一下也会触发 pointerover，只认鼠标；
 * 展开后别的节点移到了静止的鼠标下面也会触发，位置没变就不算
 */
function onPointerOver(event: PointerEvent): void {
  const isStill = event.clientX === pointer.x && event.clientY === pointer.y
  if (!isStill && event.pointerType === 'mouse') hover(nodeOf(itemAt(event)))
}

/** 路线里用左右方向键换步；在输入框里、或带着修饰键时不管 */
function stepByKey(event: KeyboardEvent): void {
  if (
    !tour.value ||
    event.target instanceof HTMLInputElement ||
    event.metaKey ||
    event.altKey ||
    event.ctrlKey ||
    event.shiftKey
  )
    return
  if (event.key === 'ArrowRight') goTo(step.value + 1)
  else if (event.key === 'ArrowLeft') goTo(step.value - 1)
}

function onKeydown(event: KeyboardEvent): void {
  // 站内搜索的弹窗打开时，按键归弹窗
  if (document.querySelector('.VPLocalSearchBox')) return
  if (event.key === 'Escape') {
    // 先关掉正在看的东西，什么都没开着时才退出全屏
    if (!hasPanelContent.value) isFull.value = false
    close()
    query.value = ''
  } else {
    stepByKey(event)
  }
}

// ---- 线 ----

const branches = computed(() => branchLines(placed.value, boxes.value))
const panels = computed(() => filePanels(placed.value, boxes.value))

/** 两头都换成看得见的节点；收进同一个分组、或者一头包含另一头的不画，重合的只画一条 */
const visibleEdges = computed(() => {
  const result = new Map<string, Link>()
  for (const edge of focus.value.edges) {
    const from = visibleId(edge.from)
    const to = visibleId(edge.to)
    const isInside = from === to || isWithin(from, to) || isWithin(to, from)
    if (!isInside) result.set(`${from}>${to}`, { from, to })
  }
  return Array.from(result, ([, edge]) => edge)
})

const opposite = { left: 'right', right: 'left' } as const

const routes = computed(() => {
  const ends = new Map<string, RouteEnd>()
  for (const [id, { item, side: outer = 'right' }] of placed.value) {
    const box = boxes.value.get(id)
    if (!box) continue
    ends.set(id, {
      box,
      outer,
      isRow: item.shape === 'row',
      around: isOpen(id) && isFileTree(item) ? opposite[outer] : outer,
      // 文件树的箭头在行里面，外侧边上没有圆圈
      hasToggle: canToggle(item) && item.shape !== 'row',
    })
  }
  return routeEdges(visibleEdges.value, ends, scene.value.maxBulge)
})

/** 文件树算在哪一项上；不在文件树里时就是它自己 */
function treeOwner(id: string): string {
  return entries.value.get(id)?.treeId ?? id
}

/** 全部内容的范围 */
const bounds = computed<Bounds>(
  () =>
    boundsOf(Array.from(placed.value.values(), ({ box }) => box)) ?? {
      left: 0,
      top: 0,
      right: 1,
      bottom: 1,
    },
)

// ---- 展开收起、移动视野 ----

const viewport = ref<InstanceType<typeof MapViewport>>()
const canvas = ref<HTMLElement>()
const root = ref<HTMLElement>()
const toolbar = ref<HTMLElement>()
const side = ref<HTMLElement>()

/** 左下角的按钮占的高度 */
const CONTROLS_HEIGHT = 44

/** 画布铺满整页，工具栏和详情浮在上面：摆放节点时要避开它们 */
function visibleArea(): Bounds {
  const { left, top, width, height } = root.value!.getBoundingClientRect()
  const panel = side.value!.getBoundingClientRect()
  return {
    left: 0,
    top: toolbar.value!.getBoundingClientRect().bottom - top,
    // 说明收起来时面板不显示，宽度是 0
    right: panel.width > 0 ? panel.left - left : width,
    bottom: height - CONTROLS_HEIGHT,
  }
}

/** 面板的关闭按钮：先关详情，没有详情时收起说明 */
function closePanel(): void {
  if (hasPanelContent.value) close()
  else isGuideOpen.value = false
}

watch(isGuideOpen, () => viewport.value?.settle(), { flush: 'post' })

// 面板换了内容就从头看：滚动的是外面的容器，不会自己回到顶部
watch(
  [currentId, tourId, query],
  () => {
    if (side.value) side.value.scrollTop = 0
  },
  { flush: 'post' },
)

function boundsOfIds(ids: Iterable<string>): Bounds | undefined {
  const found: Box[] = []
  for (const id of ids) {
    const item = placed.value.get(id)
    if (item) found.push(item.box)
  }
  return boundsOf(found)
}

/** 展开一个项目时，和它有关系的分组也打开：鼠标放到文件上，才看得见具体连到谁 */
function relatedGroups(id: string): string[] {
  const item = entries.value.get(id)?.item
  if (!item?.node || !isFileTree(item)) return []
  return scene.value
    .edgesOf(item.node)
    .flatMap((edge) => [edge.from, edge.to])
    .flatMap((node) => entries.value.get(itemIdOf(node))?.ancestors ?? [])
}

function toggle(id: string): void {
  const before = placed.value.get(id)?.box
  const next = new Set(opened.value)
  if (!next.delete(id)) {
    next.add(id)
    for (const group of relatedGroups(id)) next.add(group)
  }
  opened.value = next
  const after = placed.value.get(id)?.box
  if (!before || !after) return
  // 上下的节点会让出位置，点的这个留在原地
  viewport.value?.hold(after.left - before.left, after.top - before.top)
  if (!next.has(id)) return
  const visible = Array.from(placed.value, ([key]) => key)
  const area = boundsOfIds(visible.filter((key) => key === id || isWithin(key, id)))
  const anchor = boundsOfIds([id])
  if (area && anchor) viewport.value?.reveal(area, anchor)
}

const isExpanded = computed(() => scene.value.groupIds.every((id) => opened.value.has(id)))

function toggleAll(): void {
  opened.value = isExpanded.value ? initialOpened() : new Set(scene.value.groupIds)
  viewport.value?.fit(bounds.value)
}

/** 把正在看的节点和有关系的节点都展开，再移进视野 */
async function arrange(base: Set<string>): Promise<void> {
  const isPinned = currentId.value !== '' || (hoveredId.value === '' && !matches.value)
  const items = isPinned ? Array.from(focus.value.nodes ?? [], (id) => itemIdOf(id)) : []
  const current = nodesById.value.get(currentId.value)?.project
  // 文件树很长：不是正在看的项目就不跟着打开，线连到项目上
  const needed = items.filter(
    (id) => project.value || [undefined, current].includes(nodeProject(id)),
  )
  opened.value = new Set([
    ...base,
    ...needed.flatMap((id) => entries.value.get(id)?.ancestors ?? []),
    // 点项目本身就是想看里面有什么
    ...(current ? [treeOwner(currentItemId.value)] : []),
  ])
  // 等详情面板出现，才知道它盖住了多少
  await nextTick()
  if (currentId.value) follow()
  else viewport.value?.fit(boundsOfIds(items) ?? bounds.value)
}

/** 画布上平移到当前的节点；窄屏的大纲里滚动页面 */
function follow(): void {
  const id = currentItemId.value
  if (matchMedia(LIST_QUERY).matches) {
    const element = canvas.value?.querySelector(`[data-item="${CSS.escape(id)}"]`)
    const isReduced = matchMedia('(prefers-reduced-motion: reduce)').matches
    element?.scrollIntoView({ block: 'nearest', behavior: isReduced ? 'auto' : 'smooth' })
    return
  }
  const anchor = boundsOfIds([id])
  // 走路线时看得见从哪一站过来；选中节点时尽量把有关系的都放进来
  const previous = tour.value?.steps[step.value - 1]?.node ?? currentId.value
  const related = tour.value ? [previous, currentId.value] : [...(focus.value.nodes ?? [])]
  const owner = treeOwner(id)
  const treeRows = project.value
    ? []
    : Array.from(placed.value, ([key, { treeId }]) => (treeId === owner ? [key] : [])).flat()
  const area = boundsOfIds([...related.map((node) => itemIdOf(node)), ...treeRows])
  if (!area || !anchor) return
  if (treeRows.length === 0) {
    viewport.value?.reveal(area, anchor)
    return
  }
  // 看项目时整棵文件树和它外侧的线都要露出来，宁可再小一点
  viewport.value?.reveal({ ...area, right: area.right + TREE_LINES_WIDTH }, anchor, 0.5)
}

// 地址栏里带着视图、节点或路线打开时，也会走到这里
watch([viewId, projectId, selectedId, tourId], ([newView, newProject], [oldView, oldProject]) => {
  // 换视图时从头展开：每个视图只打开用得到的分组
  const isNewView = newView !== oldView || newProject !== oldProject
  if (isNewView || currentId.value) void arrange(isNewView ? initialOpened() : opened.value)
})
watch(step, () => {
  if (tour.value) follow()
})

// ---- 拖动 ----

/** 按住它拖的是谁。文件树是一个整体，按住哪一行都拖整个项目；思维导图的中心拖的是画布 */
function movableId(id: string): string | undefined {
  const shape = entries.value.get(id)?.item.shape
  return shape === 'heading' || shape === 'root' ? undefined : treeOwner(id)
}

/** 按在节点上拖节点，下级跟着走；其余地方、还有中心，拖的是画布 */
function grab(target: Element): Grabbed | undefined {
  const pressed = target.closest<HTMLElement>('[data-item]')?.dataset.item
  if (pressed === undefined) return undefined
  const id = movableId(pressed)
  if (id === undefined) return undefined
  return {
    move: (x, y) => {
      isMoving.value = true
      moveBy(id, x, y)
      // 指针被画框抓着，节点收不到悬停：拖动时一直突出它的关系
      hover(nodeOf(pressed))
    },
    drop: () => {
      isMoving.value = false
      hover('')
      save()
    },
  }
}

/** 键盘上用 Shift + 方向键移动当前的节点 */
const MOVE_KEYS: Record<string, [number, number]> = {
  ArrowLeft: [-20, 0],
  ArrowRight: [20, 0],
  ArrowUp: [0, -20],
  ArrowDown: [0, 20],
}

function moveByKey(event: KeyboardEvent): void {
  const distance = MOVE_KEYS[event.key]
  const id = movableId(itemAt(event))
  if (id === undefined || !distance || !event.shiftKey) return
  event.preventDefault()
  moveBy(id, ...distance)
  save()
}

/** 键盘走到节点上：显示它的关系，在画框外面时跟过去 */
function onFocusIn(event: FocusEvent): void {
  const id = itemAt(event)
  hover(nodeOf(id))
  const box = boundsOfIds([id])
  if (box && event.target instanceof Element && event.target.matches(':focus-visible')) {
    viewport.value?.reveal(box, box)
  }
}

onMounted(() => addEventListener('keydown', onKeydown))
onBeforeUnmount(() => removeEventListener('keydown', onKeydown))

/** 窄屏上是跟着页面滚动的大纲，也没有退出全屏的按钮：手机从横屏转回竖屏时退出全屏 */
function onListChange(event: MediaQueryListEvent): void {
  if (event.matches) isFull.value = false
}

const listQuery = shallowRef<MediaQueryList>()
onMounted(() => {
  listQuery.value = matchMedia(LIST_QUERY)
  listQuery.value.addEventListener('change', onListChange)
})
onBeforeUnmount(() => listQuery.value?.removeEventListener('change', onListChange))

// 路线关掉或换掉时回到第一步
watch(tourId, () => {
  step.value = 0
})

/** 详情上面写它在导图的哪里 */
const where = computed(() => {
  if (project.value) return project.value.label
  const ancestors = entries.value.get(currentItemId.value)?.ancestors.slice(1) ?? []
  // 目录的名字自带斜杠
  return ancestors.map((id) => entries.value.get(id)?.item.label.replace(/\/$/, '')).join(' / ')
})
</script>

<template>
  <div ref="root" class="repo-map" :class="{ full: isFull }">
    <div ref="toolbar" class="toolbar">
      <FilterChips
        class="views"
        :model-value="viewId"
        label="看什么"
        :options="viewOptions"
        @update:model-value="changeView"
      />
      <FilterChips
        v-if="project"
        class="views"
        :model-value="projectId"
        label="项目"
        :options="projectOptions"
        @update:model-value="changeProject"
      />
      <label class="search">
        <IconSearch aria-hidden="true" />
        <input
          v-model="query"
          type="search"
          placeholder="搜索工具、命令或想做的事"
          aria-label="在地图里搜索"
          @input="close"
          @keydown.enter="selectFirstMatch"
        />
      </label>
      <button
        v-if="!isGuideOpen && !hasPanelContent"
        type="button"
        class="guide-button"
        @click="isGuideOpen = true"
      >
        路线和说明
      </button>
    </div>

    <MapViewport
      ref="viewport"
      v-model:full="isFull"
      class="map"
      :visible="visibleArea"
      :bounds="bounds"
      :grab="grab"
      :can-reset="isChanged"
      :is-expanded="isExpanded"
      @reset="reset"
      @toggle-all="toggleAll"
    >
      <svg class="lines" width="1" height="1" aria-hidden="true">
        <defs>
          <marker
            v-for="name in ['normal', 'strong']"
            :id="`map-arrow-${name}`"
            :key="name"
            viewBox="0 0 8 8"
            refX="7"
            refY="4"
            markerWidth="9"
            markerHeight="9"
            markerUnits="userSpaceOnUse"
            orient="auto"
          >
            <path d="M0.5 0.5 7 4 0.5 7.5Z" :class="`arrow-${name}`" />
          </marker>
        </defs>
        <rect
          v-for="{ id, box } in panels"
          :key="id"
          class="tree-panel"
          :x="box.left"
          :y="box.top"
          :width="box.width"
          :height="box.height"
          rx="6"
        />
        <path
          v-for="{ id, path, color } in panels.filter((panel) => panel.path)"
          :key="id"
          :d="path"
          class="branch-line"
          :class="[`color-${color}`, { dimmed: isDimmed(id) }]"
          stroke-width="1.5"
        />
        <path
          v-for="line in branches"
          :key="line.id"
          :d="line.path"
          class="branch-line"
          :class="[`color-${line.color}`, { dimmed: isDimmed(line.id) }]"
          :stroke-width="line.width"
        />
        <path
          v-for="route in routes"
          :key="route.key"
          :d="route.path"
          class="relation"
          :class="{ strong: isStrongEdge(route.edge) }"
          :marker-end="`url(#map-arrow-${isStrongEdge(route.edge) ? 'strong' : 'normal'})`"
        />
      </svg>
      <!-- 悬停只是提前预览关系：点开节点能拿到同样的信息，键盘走到节点上时由 focusin 做同样的事 -->
      <!-- eslint-disable-next-line vuejs-accessibility/no-static-element-interactions -- 见上一行 -->
      <ul
        ref="canvas"
        class="canvas"
        :aria-label="project ? `${project.label} 的文件和关系` : 'ruleo 的思维导图'"
        @pointermove="onPointerMove"
        @pointerover="onPointerOver"
        @pointerleave="hover('')"
        @focusin="onFocusIn"
        @focusout="hover('')"
        @keydown="moveByKey"
      >
        <MapNode
          v-for="[id, item] in placed"
          :key="id"
          :class="[item.color && `color-${item.color}`, { raised: lastMoved === id }]"
          :entry="entries.get(id)!"
          :open="item.isOpen"
          :box="boxes.get(id) ?? item.box"
          :selected="currentItemId === id"
          :dimmed="isDimmed(id)"
          :lit="isLit(id)"
          :order="itemOrder.get(id)"
          @press="select(nodeOf(id))"
          @toggle="toggle(id)"
        />
      </ul>
    </MapViewport>

    <aside ref="side" class="side" :class="{ open: hasPanelContent, guide: isGuideOpen }">
      <MapPanel
        :nodes-by-id="nodesById"
        :edges="scene.edges"
        :tours="data.tours"
        :projects="data.projects"
        :project="project"
        :view="view"
        :node="selected"
        :where="where"
        :tour="tour"
        :step="step"
        :matches="matches"
        @select="select"
        @start-tour="startTour"
        @open-project="openProject"
        @go="goTo"
        @close="closePanel"
      />
    </aside>
  </div>
</template>

<style scoped>
.repo-map {
  /* 强调色：亮色下金黄在白底上看不清，换成深一些的琥珀色（和首页一致） */
  --map-accent: #9a6700;
  --map-line: rgb(20 22 26 / 24%);
  --map-edge: rgb(20 22 26 / 38%);
  --map-card: var(--vp-c-bg-elv);
  --map-on-branch: #fff;
  --map-command: #f7f3e8;
  --map-selected: #fbf0d3;
  --map-dot: rgb(20 22 26 / 13%);
  --panel-width: 320px;

  position: relative;
  overflow: clip;
  height: calc(100dvh - var(--vp-nav-height) - var(--vp-layout-top-height, 0px));
  min-height: 420px;
}

.dark .repo-map {
  --map-accent: var(--vp-c-brand-1);
  --map-line: rgb(255 255 255 / 22%);
  --map-edge: rgb(255 255 255 / 36%);
  --map-card: #1a1917;
  --map-on-branch: #0b0b0b;
  --map-command: #211d13;
  --map-selected: #33290f;
  --map-dot: rgb(255 255 255 / 11%);
}

/* 每个分支一个颜色，深浅两套都保证上面的字看得清 */
.color-blue {
  --branch: #2f5fd0;
}

.color-green {
  --branch: #23784f;
}

.color-purple {
  --branch: #6b4fc8;
}

.color-cyan {
  --branch: #0b7285;
}

.color-pink {
  --branch: #b03a78;
}

.dark .color-blue {
  --branch: #7c9bff;
}

.dark .color-green {
  --branch: #4fbf8b;
}

.dark .color-purple {
  --branch: #a78bfa;
}

.dark .color-cyan {
  --branch: #4fc3dc;
}

.dark .color-pink {
  --branch: #f08cbb;
}

/* 工具栏和详情浮在画布上，空隙处仍然能拖画布 */
.toolbar {
  position: absolute;
  z-index: 2;
  top: 16px;
  right: 16px;
  left: 16px;
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  align-items: center;
  pointer-events: none;
}

.toolbar:has(~ .side:is(.open, .guide)) {
  right: calc(var(--panel-width) + 32px);
}

.toolbar > * {
  pointer-events: auto;
}

.views,
.search,
.guide-button {
  min-height: 40px;
  border: 1px solid var(--vp-c-border);
  border-radius: 4px;
  background: var(--vp-c-bg-elv);
}

.views {
  padding: 5px 10px;
}

.search {
  display: flex;
  flex: 0 1 260px;
  gap: 8px;
  align-items: center;
  padding: 0 10px;
  color: var(--vp-c-text-2);
}

.guide-button {
  margin-left: auto;
  padding: 0 14px;
  font-size: 13px;
  font-weight: 600;
  color: var(--vp-c-text-1);
}

.guide-button:hover {
  border-color: var(--map-accent);
}

.guide-button:focus-visible {
  outline: 2px solid var(--map-accent);
  outline-offset: 2px;
}

.search:focus-within {
  border-color: var(--map-accent);
}

.search input {
  flex: 1;
  min-width: 0;
  font-size: 14px;
  line-height: 34px;
  outline: none;
  color: var(--vp-c-text-1);
}

.canvas {
  margin: 0;
  padding: 0;
  list-style: none;
}

/* 起点在导图的中心，线画到外面去；节点的 z-index 都比它大，线从节点后面经过 */
.lines {
  position: absolute;
  top: 0;
  left: 0;
  overflow: visible;
  pointer-events: none;
}

.tree-panel {
  fill: var(--map-card);
  stroke: var(--map-edge);
}

.branch-line {
  fill: none;
  stroke: var(--branch);
  stroke-linecap: round;
  transition: opacity 0.18s;
}

.branch-line.dimmed {
  opacity: 0.14;
}

/* 用虚线：分支的实线是主干，关系只是叠在上面的提示 */
.relation {
  fill: none;
  stroke: var(--map-edge);
  stroke-width: 1.5;
  stroke-dasharray: 6 5;
}

.relation.strong {
  stroke: var(--map-accent);
}

.arrow-normal {
  fill: var(--map-edge);
}

.arrow-strong {
  fill: var(--map-accent);
}

/* 刚拖过的叠在最上面 */
.canvas .raised {
  z-index: 6;
}

.side {
  position: absolute;
  z-index: 2;
  top: 16px;
  right: 16px;
  overflow-y: auto;
  overscroll-behavior: contain;
  width: var(--panel-width);
  max-height: calc(100% - 32px);
  padding: 16px;
  border: 1px solid var(--vp-c-border);
  border-radius: 4px;
  background: var(--vp-c-bg-elv);
}

.side:not(.open, .guide) {
  display: none;
}

/* 全屏：连导航栏也盖住 */
.repo-map.full {
  position: fixed;
  z-index: 60;
  height: auto;
  background: var(--vp-c-bg);
  inset: 0;
}

/* 大纲里滚到某个节点时，不被导航栏挡住 */
.canvas > * {
  scroll-margin: calc(var(--vp-nav-height) + 20px) 0 20px;
}

/* 放不下导图：按层缩进的大纲，跟着页面滚动。不画线，靠突出显示和详情里的关系列表 */
@media (max-width: 767px) {
  .repo-map {
    overflow: visible;
    height: auto;
    padding: 16px 24px 48px;
  }

  .toolbar,
  .toolbar:has(~ .side:is(.open, .guide)) {
    position: static;
    margin-bottom: 20px;
  }

  .views {
    border: none;
    padding: 0;
    background: none;
  }

  .search {
    flex: 1 1 100%;
  }

  .guide-button,
  .lines {
    display: none;
  }

  /* 说明排在大纲下面 */
  .side,
  .side:not(.open, .guide) {
    position: static;
    display: block;
    width: auto;
    max-height: none;
    margin-top: 32px;
    padding: 0;
    border: none;
    background: none;
  }

  /* 详情从底部出现 */
  .side.open {
    position: fixed;
    z-index: 20;
    top: auto;
    right: 0;
    bottom: 0;
    left: 0;
    max-height: 46vh;
    margin: 0;
    padding: 16px 24px 24px;
    border-top: 1px solid var(--vp-c-border);
    border-radius: 0;
    background: var(--vp-c-bg-elv);
    box-shadow: 0 -8px 28px rgb(0 0 0 / 14%);
  }

  /* 滚到某个节点时不被它挡住 */
  .canvas > * {
    scroll-margin-bottom: calc(46vh + 20px);
  }
}
</style>

<style>
/* 全屏时锁住后面的页面 */
html:has(.repo-map.full) {
  overflow: hidden;
}
</style>
