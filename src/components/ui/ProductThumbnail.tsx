import { useState, type ImgHTMLAttributes } from 'react'
import { productThumbnailUrl } from '../../lib/productImages'

type ProductThumbnailProps = Omit<ImgHTMLAttributes<HTMLImageElement>, 'src'> & {
  src: string
}

/**
 * Listing-sized image for cards, carts and admin tables. Older uploads and
 * manually entered URLs have no thumbnail, so a failed load retries the
 * original image once.
 */
export function ProductThumbnail({ src, ...props }: ProductThumbnailProps) {
  const [failedFor, setFailedFor] = useState<string | null>(null)
  const thumbnail = productThumbnailUrl(src)
  const useOriginal = failedFor === src || !thumbnail

  return (
    <img
      {...props}
      src={useOriginal ? src : (thumbnail ?? src)}
      onError={(event) => {
        if (!useOriginal) setFailedFor(src)
        props.onError?.(event)
      }}
    />
  )
}
