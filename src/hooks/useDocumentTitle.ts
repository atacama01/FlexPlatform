import { useEffect } from 'react'

export function useDocumentTitle(title: string | undefined, storeName = 'Flex Store'): void {
  useEffect(() => {
    if (!title) return
    const previous = document.title
    const suffix = storeName.trim() || 'Flex Store'
    document.title = title === suffix ? title : `${title} - ${suffix}`
    return () => {
      document.title = previous
    }
  }, [title, storeName])
}
