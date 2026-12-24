import { useEffect } from 'react'
import { brandName } from '../config/brand'

export function useDocumentTitle(title: string | undefined, storeName = brandName): void {
  useEffect(() => {
    if (!title) return
    const previous = document.title
    const suffix = storeName.trim() || brandName
    document.title = title === suffix ? title : `${title} - ${suffix}`
    return () => {
      document.title = previous
    }
  }, [title, storeName])
}
