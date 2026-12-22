'use client'

import { useId, useMemo, useRef, useState, type KeyboardEvent } from 'react'

export type SevaSearchOption = {
  id: string
  sevaNumber?: number
  sevaName: string
  amount: number
}

const MAX_RESULTS = 50

function normalize(text: string): string {
  return text.normalize('NFC').toLocaleLowerCase().trim()
}

function optionLabel(option: SevaSearchOption): string {
  const amount = Number.isInteger(option.amount) ? String(option.amount) : option.amount.toFixed(2)
  const prefix = option.sevaNumber === undefined ? '' : `${option.sevaNumber} – `
  return `${prefix}${option.sevaName} (Rs. ${amount})`
}

export default function SevaSearchSelect({
  options,
  value,
  onSelect,
}: {
  options: SevaSearchOption[]
  value: string
  onSelect: (id: string) => void
}) {
  const listId = useId()
  const inputRef = useRef<HTMLInputElement>(null)
  const [query, setQuery] = useState('')
  const [isOpen, setIsOpen] = useState(false)
  const [highlight, setHighlight] = useState(0)

  const selected = options.find((option) => option.id === value)

  const results = useMemo(() => {
    const text = normalize(query)
    if (!text) return options.slice(0, MAX_RESULTS)
    if (/^\d+$/.test(text)) {
      const byNumber = options
        .filter((option) => option.sevaNumber !== undefined && String(option.sevaNumber).startsWith(text))
        .sort((a, b) => {
          const exactA = String(a.sevaNumber) === text ? 0 : 1
          const exactB = String(b.sevaNumber) === text ? 0 : 1
          return exactA - exactB || (a.sevaNumber ?? 0) - (b.sevaNumber ?? 0)
        })
      const byName = options.filter(
        (option) => !byNumber.includes(option) && normalize(option.sevaName).includes(text),
      )
      return [...byNumber, ...byName].slice(0, MAX_RESULTS)
    }
    return options.filter((option) => normalize(option.sevaName).includes(text)).slice(0, MAX_RESULTS)
  }, [options, query])

  function choose(option: SevaSearchOption) {
    onSelect(option.id)
    setQuery('')
    setIsOpen(false)
  }

  function handleKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'ArrowDown') {
      event.preventDefault()
      setIsOpen(true)
      setHighlight((current) => Math.min(current + 1, results.length - 1))
    } else if (event.key === 'ArrowUp') {
      event.preventDefault()
      setHighlight((current) => Math.max(current - 1, 0))
    } else if (event.key === 'Enter' && isOpen && results[highlight]) {
      event.preventDefault()
      choose(results[highlight])
    } else if (event.key === 'Escape' && isOpen) {
      event.preventDefault()
      setIsOpen(false)
    }
  }

  return (
    <div className="seva-search">
      <input
        ref={inputRef}
        type="text"
        role="combobox"
        aria-expanded={isOpen}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={isOpen && results[highlight] ? `${listId}-${highlight}` : undefined}
        autoComplete="off"
        placeholder={selected ? optionLabel(selected) : 'Type seva number or name'}
        value={isOpen ? query : selected && !query ? optionLabel(selected) : query}
        onFocus={() => {
          setIsOpen(true)
          setHighlight(0)
        }}
        onBlur={() => {
          setIsOpen(false)
          setQuery('')
        }}
        onChange={(event) => {
          setQuery(event.currentTarget.value)
          setIsOpen(true)
          setHighlight(0)
        }}
        onKeyDown={handleKeyDown}
      />
      {isOpen && (
        <ul className="seva-search-list" role="listbox" id={listId}>
          {results.length === 0 ? (
            <li className="seva-search-empty" role="option" aria-selected="false">No matching seva</li>
          ) : (
            results.map((option, index) => (
              <li
                key={option.id}
                id={`${listId}-${index}`}
                role="option"
                aria-selected={index === highlight}
                className={index === highlight ? 'is-highlighted' : undefined}
                dir="auto"
                onMouseDown={(event) => {
                  event.preventDefault()
                  choose(option)
                }}
                onMouseEnter={() => setHighlight(index)}
              >
                {optionLabel(option)}
              </li>
            ))
          )}
        </ul>
      )}
    </div>
  )
}
