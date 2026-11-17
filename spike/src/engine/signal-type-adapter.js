// signal-type-adapter.js — #80 形状适配（浏览器可用：零依赖、零 import）。
// 输入：富形状 [{type, signals: (string | {word, class})[]}]（两种元素混用合法）；
// 输出：新数组 [{type, signals: [string]}]——富对象取 word、丢 class，字符串
// 原样透传，顺序保留，输入不被改动（UI 留着富形状做 #80 着色）。
// 两个消费者：UI 内存中调 runEngine 前转换（#41）、cli.js 的默认第三参。
export function toEngineSignalType(signalType) {
  return signalType.map(t => ({ type: t.type, signals: t.signals.map(w => (typeof w === 'string' ? w : w.word)) }))
}
