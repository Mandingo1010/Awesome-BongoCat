import type { CursorPoint } from '@/utils/monitor'

import { LogicalSize } from '@tauri-apps/api/dpi'
import { resolveResource, sep } from '@tauri-apps/api/path'
import { getCurrentWebviewWindow } from '@tauri-apps/api/webviewWindow'
import { message } from 'ant-design-vue'
import { isNil, round } from 'es-toolkit'
import { nth } from 'es-toolkit/compat'
import { ref } from 'vue'

import live2d from '../utils/live2d'

import { useCatStore } from '@/stores/cat'
import { useModelStore } from '@/stores/model'
import { getCursorMonitor } from '@/utils/monitor'

const appWindow = getCurrentWebviewWindow()

export interface ModelSize {
  width: number
  height: number
}

export function useModel() {
  const modelStore = useModelStore()
  const catStore = useCatStore()
  const modelSize = ref<ModelSize>()
  const isAnimating = ref(false)

  async function handleLoad() {
    try {
      if (!modelStore.currentModel) return

      const { path } = modelStore.currentModel

      await resolveResource(path)

      const { width, height, ...rest } = await live2d.load(path)

      modelSize.value = { width, height }

      handleResize()

      Object.assign(modelStore, rest)
    } catch (error) {
      message.error(String(error))
    }
  }

  function handleDestroy() {
    live2d.destroy()
  }

  async function handleResize() {
    if (!modelSize.value) return

    live2d.resizeModel(modelSize.value)

    const { width, height } = modelSize.value

    if (round(innerWidth / innerHeight, 1) !== round(width / height, 1)) {
      await appWindow.setSize(
        new LogicalSize({
          width: innerWidth,
          height: Math.ceil(innerWidth * (height / width)),
        }),
      )
    }

    const size = await appWindow.size()

    catStore.window.scale = round((size.width / width) * 100)
  }

  const handlePress = async (key: string) => {
    const path = modelStore.supportKeys[key]

    if (!path) return

    // 获取当前按键的手部方向
    const dirName = nth(path.split(sep()), -2)!
    const isLeftHand = dirName.includes('left')

    if (catStore.model.single) {
      // 如果正在动画中，忽略新的按键请求
      if (isAnimating.value) return

      // 检查是否已经有按键按下
      const existingKeys = Object.entries(modelStore.pressedKeys)

      if (existingKeys.length > 0) {
        // 有按键按下，需要执行切换动画
        isAnimating.value = true

        // 1. 立即释放所有现有按键
        for (const [existingKey] of existingKeys) {
          handleRelease(existingKey)
        }

        // 2. 等待抬手动画时间
        await new Promise(resolve => setTimeout(resolve, 150))

        // 3. 按下新按键
        modelStore.pressedKeys[key] = path

        // 4. 重置动画状态
        isAnimating.value = false
      } else {
        // 没有按键按下，直接按下
        modelStore.pressedKeys[key] = path
      }
    } else {
      // 非单键模式，但也要避免同时显示多只手的问题
      // 释放同手的按键
      const filterKeys = Object.entries(modelStore.pressedKeys).filter(([, value]) => {
        return value.includes(dirName)
      })

      for (const [existingKey] of filterKeys) {
        handleRelease(existingKey)
      }

      modelStore.pressedKeys[key] = path
    }
  }

  const handleRelease = (key: string) => {
    delete modelStore.pressedKeys[key]

    // 如果释放按键时没有任何按键按下，重置动画状态
    if (Object.keys(modelStore.pressedKeys).length === 0) {
      isAnimating.value = false
    }
  }

  function handleKeyChange(isLeft = true, pressed = true) {
    const id = isLeft ? 'CatParamLeftHandDown' : 'CatParamRightHandDown'

    live2d.setParameterValue(id, pressed)
  }

  function handleMouseChange(key: string, pressed = true) {
    const id = key === 'Left' ? 'ParamMouseLeftDown' : 'ParamMouseRightDown'

    live2d.setParameterValue(id, pressed)
  }

  async function handleMouseMove(point: CursorPoint) {
    const monitor = await getCursorMonitor(point)

    if (!monitor) return

    const { size, position, cursorPoint } = monitor

    const xRatio = (cursorPoint.x - position.x) / size.width
    const yRatio = (cursorPoint.y - position.y) / size.height

    for (const id of ['ParamMouseX', 'ParamMouseY', 'ParamAngleX', 'ParamAngleY']) {
      const { min, max } = live2d.getParameterRange(id)

      if (isNil(min) || isNil(max)) continue

      const isXAxis = id.endsWith('X')

      const ratio = isXAxis ? xRatio : yRatio
      let value = max - (ratio * (max - min))

      if (isXAxis && catStore.model.mouseMirror) {
        value *= -1
      }

      live2d.setParameterValue(id, value)
    }
  }

  async function handleAxisChange(id: string, value: number) {
    const { min, max } = live2d.getParameterRange(id)

    live2d.setParameterValue(id, Math.max(min, value * max))
  }

  return {
    modelSize,
    handlePress,
    handleRelease,
    handleLoad,
    handleDestroy,
    handleResize,
    handleKeyChange,
    handleMouseChange,
    handleMouseMove,
    handleAxisChange,
  }
}
