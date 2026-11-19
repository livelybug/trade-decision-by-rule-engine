// #82：UI 颜色只来自配置。makeColorResolver 输入：color.yaml 原文
// （class → 色 token）+ signalTypes 数组（type → signals[{word, class}]，
// 展平即 word → class）。输出 { wordColor, classColor, wordClassOf }，
// 未知词/未知 class 一律 undefined。colors = 当前配置集（@config）的实例。
import { load } from 'js-yaml'
import colorYaml from '@config/color.yaml?raw'
import signalTypes from '@config/out/signal-type.json'

export function makeColorResolver(colorYamlText, signalTypesArr) {
  const classToColor = new Map(load(colorYamlText).map((e) => [e.class, e.color]))
  const wordToClass = new Map()
  for (const { signals } of signalTypesArr) {
    for (const { word, class: cls } of signals) {
      wordToClass.set(word, cls)
    }
  }
  return {
    wordColor: (word) => classToColor.get(wordToClass.get(word)),
    classColor: (cls) => classToColor.get(cls),
    wordClassOf: (word) => wordToClass.get(word),
  }
}

export const colors = makeColorResolver(colorYaml, signalTypes)
