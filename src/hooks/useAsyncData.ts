import { useCallback, useEffect, useRef, useState } from 'react'
import { errorMessage } from '../lib/errors'

export interface AsyncDataResult<T> {
  data: T | null
  loading: boolean
  error: string | null
  refresh: () => void
  setData: React.Dispatch<React.SetStateAction<T | null>>
}

/**
 * Small data-fetching hook for this single-seller app.
 * The loader is kept in a ref so callers do not have to memoize it.
 */
export function useAsyncData<T>(
  loader: () => Promise<T>,
  deps: unknown[],
): AsyncDataResult<T> {
  const loaderRef = useRef(loader)
  loaderRef.current = loader

  const [data, setData] = useState<T | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [version, setVersion] = useState(0)
  const requestRef = useRef(0)

  useEffect(() => {
    const requestId = ++requestRef.current
    let active = true

    setLoading(true)
    setError(null)

    loaderRef
      .current()
      .then((result) => {
        if (active && requestId === requestRef.current) setData(result)
      })
      .catch((loadError: unknown) => {
        if (active && requestId === requestRef.current) {
          setError(errorMessage(loadError))
        }
      })
      .finally(() => {
        if (active && requestId === requestRef.current) setLoading(false)
      })

    return () => {
      active = false
    }
    // Caller controls re-fetching through the deps array and refresh().
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, version])

  const refresh = useCallback(() => {
    setVersion((current) => current + 1)
  }, [])

  return { data, loading, error, refresh, setData }
}
