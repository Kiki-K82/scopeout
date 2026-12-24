import { useEffect, useRef, useState } from 'react'
import * as pdfjsLib from 'pdfjs-dist'
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url'
import { supabase } from './supabaseClient'

pdfjsLib.GlobalWorkerOptions.workerSrc = workerUrl

const CACHE_NAME = 'scopeout-docs'

// Get the PDF: from this device if it was opened before, otherwise download it and keep a copy
async function getPdfData(doc) {
    const key = '/docs-cache/' + doc.path
    const cache = 'caches' in window ? await caches.open(CACHE_NAME) : null
    if (cache) {
        const saved = await cache.match(key)
        if (saved) return saved.arrayBuffer()
    }
    if (!navigator.onLine) {
        throw new Error('This document has not been opened on this device yet, so it is not available offline.')
    }
    const { data: blob, error } = await supabase.storage.from('documents').download(doc.path)
    if (error) throw new Error(error.message)
    if (cache) await cache.put(key, new Response(blob))
    return blob.arrayBuffer()
}

function PageThumb({ pdf, number, active, onPick }) {
    const canvasRef = useRef(null)
    const wrapRef = useRef(null)
    const [visible, setVisible] = useState(false)

    // Only draw the preview once it scrolls into view
    useEffect(() => {
        const observer = new IntersectionObserver((entries) => {
            if (entries[0].isIntersecting) {
                setVisible(true)
                observer.disconnect()
            }
        }, { rootMargin: '200px' })
        observer.observe(wrapRef.current)
        return () => observer.disconnect()
    }, [])

    useEffect(() => {
        if (!visible) return
        let task = null
        let cancelled = false
        pdf.getPage(number).then((p) => {
            if (cancelled) return
            const base = p.getViewport({ scale: 1 })
            const scale = 100 / base.width
            const viewport = p.getViewport({ scale: scale * 2 })
            const canvas = canvasRef.current
            canvas.width = Math.floor(viewport.width)
            canvas.height = Math.floor(viewport.height)
            canvas.style.width = '100px'
            canvas.style.height = base.height * scale + 'px'
            task = p.render({ canvasContext: canvas.getContext('2d'), viewport })
            return task.promise
        }).catch(() => { })
        return () => {
            cancelled = true
            if (task) task.cancel()
        }
    }, [visible, pdf, number])

    return (
        <button ref={wrapRef} className={active ? 'thumb thumb-on' : 'thumb'} onClick={onPick} aria-label={'Page ' + number}>
            <canvas ref={canvasRef} className="thumb-canvas" />
            <span className="thumb-num">{number}</span>
        </button>
    )
}

export default function DocViewer({ doc, startPage, onClose }) {
    const [pdf, setPdf] = useState(null)
    const [page, setPage] = useState(startPage || 1)
    const [zoom, setZoom] = useState(1)
    const [error, setError] = useState('')
    const [showPages, setShowPages] = useState(window.innerWidth >= 700)

    function pickPage(n) {
        setPage(n)
        if (window.innerWidth < 700) setShowPages(false)
    }
    const canvasRef = useRef(null)
    const boxRef = useRef(null)
    function startDrag(e) {
        if (e.pointerType !== 'mouse') return
        e.preventDefault()
        const box = boxRef.current
        const start = { x: e.clientX, y: e.clientY, left: box.scrollLeft, top: box.scrollTop }

        function move(ev) {
            box.scrollLeft = start.left - (ev.clientX - start.x)
            box.scrollTop = start.top - (ev.clientY - start.y)
        }
        function stop() {
            window.removeEventListener('pointermove', move)
            window.removeEventListener('pointerup', stop)
        }
        window.addEventListener('pointermove', move)
        window.addEventListener('pointerup', stop)
    }

    // Load the document once
    useEffect(() => {
        let cancelled = false
        getPdfData(doc)
            .then((buffer) => pdfjsLib.getDocument({ data: buffer }).promise)
            .then((loaded) => {
                if (!cancelled) setPdf(loaded)
            })
            .catch((err) => {
                if (!cancelled) setError(err.message)
            })
        return () => {
            cancelled = true
        }
    }, [doc])

    // Draw the current page whenever the page or zoom changes
    useEffect(() => {
        if (!pdf) return
        let task = null
        pdf.getPage(page).then((p) => {
            const boxWidth = boxRef.current.clientWidth - 16
            const boxHeight = boxRef.current.clientHeight - 16
            const base = p.getViewport({ scale: 1 })
            const fit = Math.min(boxWidth / base.width, boxHeight / base.height)
            const cssScale = fit * zoom
            const cssW = base.width * cssScale
            const cssH = base.height * cssScale
            // Sharp on high-resolution screens, but capped so large sheets don't overload the phone
            const ratio = Math.min(window.devicePixelRatio || 1, Math.sqrt(16000000 / (cssW * cssH)))
            const viewport = p.getViewport({ scale: cssScale * ratio })
            const canvas = canvasRef.current
            canvas.width = Math.floor(viewport.width)
            canvas.height = Math.floor(viewport.height)
            canvas.style.width = cssW + 'px'
            canvas.style.height = cssH + 'px'
            task = p.render({ canvasContext: canvas.getContext('2d'), viewport })
            return task.promise
        }).catch(() => { })
        return () => {
            if (task) task.cancel()
        }
    }, [pdf, page, zoom, showPages])

    // Mouse wheel zooms in and out, like Bluebeam
    useEffect(() => {
        const box = boxRef.current
        function onWheel(e) {
            e.preventDefault()
            setZoom((z) => {
                const next = e.deltaY < 0 ? z + 0.25 : z - 0.25
                return Math.min(4, Math.max(1, next))
            })
        }
        box.addEventListener('wheel', onWheel, { passive: false })
        return () => box.removeEventListener('wheel', onWheel)
    }, [])

    const pages = pdf ? pdf.numPages : 0

    return (
        <div className="viewer">
            <header className="header">
                <div className="header-row">
                    <div style={{ display: 'flex', alignItems: 'center', gap: '10px', minWidth: 0 }}>
                        <button className="back-btn" onClick={onClose} aria-label="Back">‹</button>
                        <div style={{ minWidth: 0 }}>
                            <div className="header-sub">{pdf ? 'Page ' + page + ' of ' + pages : 'Loading…'}</div>
                            <div className="header-title viewer-title">{doc.name}</div>
                        </div>
                    </div>
                    <button className="back-btn" onClick={onClose} aria-label="Close document">✕</button>
                </div>
            </header>

            <div className="viewer-body">
                {showPages && pdf && (
                    <div className="pages-panel">
                        {Array.from({ length: pages }, (_, i) => i + 1).map((n) => (
                            <PageThumb key={n} pdf={pdf} number={n} active={n === page} onPick={() => pickPage(n)} />
                        ))}
                    </div>
                )}
                <div className="viewer-box" ref={boxRef} onPointerDown={startDrag}>
                    {error ? <p className="error viewer-error">{error}</p> : <canvas ref={canvasRef} className="viewer-canvas" />}
                </div>
            </div>

            <div className="viewer-bar">
                <button className={showPages ? 'viewer-pages-btn pages-on' : 'viewer-pages-btn'} onClick={() => setShowPages(!showPages)}>Pages</button>
                <button onClick={() => setPage(Math.max(1, page - 1))} disabled={page <= 1} aria-label="Previous page">‹</button>
                <button onClick={() => setPage(Math.min(pages, page + 1))} disabled={page >= pages} aria-label="Next page">›</button>
                <button onClick={() => setZoom(Math.max(1, zoom - 0.5))} disabled={zoom <= 1} aria-label="Zoom out">−</button>
                <span className="viewer-zoom">{Math.round(zoom * 100)}%</span>
                <button onClick={() => setZoom(Math.min(4, zoom + 0.5))} disabled={zoom >= 4} aria-label="Zoom in">+</button>
            </div>
        </div>
    )
}