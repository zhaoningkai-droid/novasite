/** Match the pinned browser adapter's title budget without changing the body. */
export function socialTitle(platform:string, caption:string) {
  const first = caption.trim().split(/\r\n?|\n/)[0].trim()
  if (platform === 'douyin') return {title:[...first].slice(0,30).join(''),error:''}
  if (platform === 'kuaishou' || platform === 'xiaohongshu')
    return {title:[...first].slice(0,platform === 'xiaohongshu' ? 20 : 30).join(''),error:''}
  if (platform === 'youtube') {
    const error = !first || [...first].length > 100 || new TextEncoder().encode(caption).length > 5000 || /[<>]/.test(caption)
      ? 'YouTube · 标题最多 100 字符，文案最多 5000 字节，且不能包含尖括号。' : ''
    return {title:first,error}
  }
  if (platform === 'wechat') {
    const title = [...first].slice(0,15).join('')
    const error = [...title].length < 7 || !/^[\p{L}\p{N}《》“”:+?%°]+$/u.test(title)
      ? '视频号 · 请将文案首行的前 7 至 15 字写成短标题，话题和其他标点可放在下一行。'
      : ''
    return {title,error}
  }
  return undefined
}
