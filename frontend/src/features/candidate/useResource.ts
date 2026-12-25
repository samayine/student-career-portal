import { useEffect, useState } from "react"

// Each section can fail or refresh independently of the other two.
export function useResource<T>(load: (token: string, signal: AbortSignal) => Promise<T>, token: string) {
  const [data, setData] = useState<T>()
  const [failed, setFailed] = useState(false)
  const [version, setVersion] = useState(0)

  useEffect(() => {
    const controller = new AbortController()
    load(token, controller.signal)
      .then(result => { if (!controller.signal.aborted) setData(result) })
      .catch(() => { if (!controller.signal.aborted) setFailed(true) })
    return () => controller.abort()
  }, [token, load, version])

  function reload() {
    setFailed(false)
    setData(undefined)
    setVersion(value => value + 1)
  }

  return { data, failed, reload, setData }
}
