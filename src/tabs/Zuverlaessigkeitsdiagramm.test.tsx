import { fireEvent, render, screen } from '@testing-library/react'
import { expect, it } from 'vitest'
import App from '../App'

it('creates, branches and merges transitions and preserves them across tabs', () => {
  render(<App />)
  const button = (name: string) => screen.getByRole('button', { name })
  const click = (name: string) => fireEvent.click(button(name))
  const connect = (from: string, to: string) => {
    click('Ausgang ' + from)
    click('Eingang ' + to)
  }
  click('Zuverlässigkeitsdiagramm')
  click('Serienblock')
  click('Parallelblock')
  click('Parallelblock')
  click('Serienblock')
  for (const branch of ['Parallelblock 1', 'Parallelblock 2']) {
    connect('Serienblock 1', branch)
    connect(branch, 'Serienblock 2')
  }
  connect('Serienblock 2', 'Serienblock 1')
  expect(screen.getByText('Diese Verbindung würde einen Kreis erzeugen.')).toBeVisible()
  connect('Serienblock 1', 'Parallelblock 1')
  expect(screen.getByText('Diese Verbindung besteht bereits.')).toBeVisible()
  click('Fehlerbaumanalyse')
  click('Zuverlässigkeitsdiagramm')
  expect(screen.getAllByRole('button', { name: / nach / })).toHaveLength(4)
  click('Parallelblock 2')
  click('Auswahl löschen')
  expect(screen.getAllByRole('button', { name: / nach / })).toHaveLength(2)
})

it('accepts palette and output-stub drags on their respective targets', () => {
  render(<App />)
  const button = (name: string) => screen.getByRole('button', { name })
  fireEvent.click(button('Zuverlässigkeitsdiagramm'))
  const payload = new Map<string, string>()
  const dataTransfer = {
    setData: (key: string, value: string) => payload.set(key, value),
    getData: (key: string) => payload.get(key) ?? '',
  }
  fireEvent.dragStart(button('Serienblock'), { dataTransfer })
  const drop = new MouseEvent('drop', { bubbles: true, clientX: 250, clientY: 130 })
  Object.defineProperty(drop, 'dataTransfer', { value: dataTransfer })
  fireEvent(screen.getByLabelText('Diagrammfläche'), drop)
  expect(button('Serienblock 1').parentElement).toHaveStyle({ left: '178px', top: '104px' })
  fireEvent.click(button('Parallelblock'))
  payload.clear()
  fireEvent.dragStart(button('Ausgang Serienblock 1'), { dataTransfer })
  fireEvent.drop(button('Eingang Parallelblock 1'), { dataTransfer })
  expect(button('Serienblock 1 nach Parallelblock 1')).toBeInTheDocument()
})
