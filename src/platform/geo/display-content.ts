import type { Post } from '@/payload-types'

export function geoDisplayContent(
  content: Post['content'],
  lang: string,
  slug: string,
  title: string,
) {
  // Payload resolves the shared media description again when rendering an upload.
  // Localize only this GEO view, without changing the article or shared media.
  return lang === 'en' && slug.startsWith('geo-') && content?.root
    ? {
        ...content,
        root: {
          ...content.root,
          children: content.root.children.map((node) => {
            const media = node.value
            if (
              node.type !== 'upload' ||
              !media ||
              typeof media !== 'object' ||
              !('alt' in media) ||
              typeof media.alt !== 'string' ||
              !/\p{Script=Han}/u.test(media.alt)
            )
              return node
            return { ...node, value: { ...media, alt: title } }
          }),
        },
      }
    : content
}
