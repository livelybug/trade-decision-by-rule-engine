// rollup-display.js — #42 聚合指标行（type 1）只读展示的取值器。
// Input:  tree = runEngine() 的嵌套镜像树（引擎输出），name = 聚合行名。
// Output: 该聚合的展示词（derive 命中词；无输入（子树无已填叶子）= 空白：树值
//         undefined → 模板不渲染 span（#99）；有输入而未命中 = 节点 default）。
//         树里无已列名子聚合的聚合是标量；有则形如
//         {signal, <子聚合>: 递归}——取自身一层的 signal。深度 >1 的聚合（3/4-level
//         形态等）嵌在父对象里：行名全局
//         唯一（引擎装载期校验），故按名递归查找不歧义。tree 缺席（首答未
//         落盘）或无此行 → undefined（模板层不渲染 span）。
export function derivedOf(tree, name) {
  const v = tree?.[name]
  if (v !== undefined) return v && typeof v === 'object' ? v.signal : v
  for (const child of Object.values(tree ?? {})) {
    if (!child || typeof child !== 'object') continue
    const found = derivedOf(child, name)
    if (found !== undefined) return found
  }
  return undefined
}
