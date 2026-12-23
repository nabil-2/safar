import { useState, useMemo, useEffect } from 'react'
import { Download, Layers } from 'lucide-react'
import Solver from '../travel/solver.worker.ts?worker&inline'
import type { Rules } from '../astro/rules'
import { comparisonPaths, comparisonDisplay } from '../travel/comparison'
import type { Crossing, Leg } from '../travel/types'
import { endOf } from '../travel/path'
import { Modal, Wait, PrayerIcon, Notice, errorText } from './common'
import { displayName } from './Leg'
import RouteMap from './Map'

interface Props {
  route: Leg[]
  rules: Rules
  twelve: boolean
  at: number
  onClose: () => void
}

export function ComparePaths({ route, rules, twelve, at, onClose }: Props) {
  const [i, setIndex] = useState(() => {
    const n = route.findIndex((l) => endOf(l) >= at)
    return n === -1 ? route.length - 1 : n
  })
  return (
    <Modal
      title="Compare flight paths"
      wide
      onClose={onClose}
      subtitle="See how the path and altitude affect prayer times with departure and arrival held fixed."
    >
      {route.length > 1 && (
        <label className="form-field">
          <span>Flight to compare</span>
          <select
            aria-label="Flight to compare"
            value={i}
            onChange={(e) => setIndex(Number(e.target.value))}
          >
            {route.map((l, n) => (
              <option value={n} key={n}>
                {displayName(l)}
              </option>
            ))}
          </select>
        </label>
      )}
      <Paths key={i} leg={route[i]} rules={rules} twelve={twelve} showTitle={route.length === 1} />
    </Modal>
  )
}

// A cache scoped to immutable leg and calculation setting objects allows
// revisiting comparisons without storing another copy of a saved journey.
const cache = new WeakMap<Leg, { rules: Rules; paths: Crossing[][] }>()
function Paths({
  leg,
  rules,
  twelve,
  showTitle,
}: {
  leg: Leg
  rules: Rules
  twelve: boolean
  showTitle: boolean
}) {
  const paths = useMemo(() => comparisonPaths(leg), [leg])
  const [index, highlight] = useState(0)
  const [results, setResults] = useState<Crossing[][] | undefined>(() => {
    const previous = cache.get(leg)
    return previous?.rules === rules ? previous.paths : undefined
  })
  const [progress, update] = useState(0)
  const [issue, setIssue] = useState('')
  useEffect(() => {
    if (results) return
    let worker: Worker
    try {
      worker = new Solver()
      worker.onmessage = ({ data }) => {
        if (data.progress) {
          update(data.progress)
          return
        }
        if (data.results) {
          cache.set(leg, { rules, paths: data.results })
          setResults(data.results)
        } else setIssue(data.error || 'Unable to compare these paths.')
        worker.terminate()
      }
      worker.onerror = () => {
        setIssue('Unable to open the calculator. Reload Safar and try again.')
        worker.terminate()
      }
      worker.postMessage({ compare: leg, rules })
    } catch (e) {
      setIssue(errorText(e))
    }
    return () => worker?.terminate()
  }, [leg, rules, results])
  const current = useMemo(() => [paths[index].leg], [paths, index])
  const other = useMemo(
    () => paths.filter((_, n) => n !== index).map((p) => p.leg.points),
    [paths, index],
  )
  const view = useMemo(
    () => comparisonDisplay(leg, results ?? [], twelve, index),
    [leg, results, twelve, index],
  )
  const save = async () => {
    if (!results) return
    try {
      const { comparisonCSV, saveFile } = await import('../storage/exports')
      await saveFile(
        displayName(leg),
        comparisonCSV(leg, results),
        'text/csv',
        '-path-comparison.csv',
      )
    } catch (e) {
      setIssue(errorText(e))
    }
  }
  return (
    <section className="path-comparison">
      {showTitle && <h3>{displayName(leg)}</h3>}
      <p>{view.header}</p>
      <RouteMap className="compare-map" legs={current} alternatives={other} twelve={twelve} />
      <div className="path-legend">
        <span>
          <i />
          Selected
        </span>
        <span>
          <i />
          Other paths
        </span>
        <span>
          <i />
          Coverage gap
        </span>
      </div>
      <label className="form-field">
        <span>
          <Layers size={15} /> Highlight a path · {leg.evidence!.callsign}
        </span>
        <select
          aria-label="Highlight a path"
          value={index}
          onChange={(e) => highlight(Number(e.target.value))}
        >
          {paths.map((v, n) => (
            <option key={n} value={n}>
              {(n === 0 ? 'Plan · ' : '') + v.date + ' · ' + v.archive}
            </option>
          ))}
        </select>
      </label>
      {leg.evidence?.proxy && (
        <p className="hint">These paths are from another service on the same pair of airports.</p>
      )}
      {issue && <Notice kind="bad">{issue}</Notice>}
      {!results && !issue && (
        <p role="status">
          <Wait>
            Calculating times · {progress} of {paths.length} paths
          </Wait>
        </p>
      )}
      {results && (
        <>
          {view.rows.length ? (
            <table>
              <thead>
                <tr>
                  <th>Event</th>
                  <th>{index ? 'Selected' : 'Plan'}</th>
                  <th>Range across paths</th>
                </tr>
              </thead>
              <tbody>
                {view.rows.map((row) => (
                  <tr key={row.key}>
                    <th scope="row">
                      <PrayerIcon event={row.key} />
                      {row.label}
                    </th>
                    <td>{row.value}</td>
                    <td>
                      {row.range}
                      <small>{row.sample}</small>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <Notice>None of the paths cross a prayer start or sunrise during this flight.</Notice>
          )}
          <p className="hint">{view.note}</p>
          <button className="secondary" onClick={save}>
            <Download size={15} /> Download comparison CSV
          </button>
        </>
      )}
    </section>
  )
}
