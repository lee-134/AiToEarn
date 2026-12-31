import { describe, expect, it } from 'vitest'
import { parseImageSize, pickSupportedImageSize } from './image-size.util'

const RELAY_SIZES = ['1024x1024', '1536x1024', '1024x1536']

describe('image size util', () => {
  it('parses width and height', () => {
    expect(parseImageSize('1536x1024')).toEqual({ width: 1536, height: 1024 })
    expect(parseImageSize(' 1024x1024 ')).toEqual({ width: 1024, height: 1024 })
  })

  it('rejects malformed size strings', () => {
    expect(parseImageSize('auto')).toBeNull()
    expect(parseImageSize('1024*1024')).toBeNull()
    expect(parseImageSize('0x1024')).toBeNull()
  })

  it('keeps size untouched when it is already supported', () => {
    expect(pickSupportedImageSize('1536x1024', RELAY_SIZES)).toBe('1536x1024')
  })

  it('keeps size untouched when upstream declares no supported sizes', () => {
    expect(pickSupportedImageSize('1056x1408', [])).toBe('1056x1408')
  })

  it('aligns unsupported sizes to the closest aspect ratio', () => {
    expect(pickSupportedImageSize('1056x1408', RELAY_SIZES)).toBe('1024x1536')
    expect(pickSupportedImageSize('1536x864', RELAY_SIZES)).toBe('1536x1024')
    expect(pickSupportedImageSize('1920x1920', RELAY_SIZES)).toBe('1024x1024')
    expect(pickSupportedImageSize('2560x1440', RELAY_SIZES)).toBe('1536x1024')
  })

  it('prefers the closer pixel count when aspect ratio ties', () => {
    expect(pickSupportedImageSize('864x864', RELAY_SIZES)).toBe('1024x1024')
    expect(pickSupportedImageSize('2048x1360', RELAY_SIZES)).toBe('1536x1024')
  })
})
