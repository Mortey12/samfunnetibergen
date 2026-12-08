import { describe, expect, it } from "vitest"

import { columnName, excelDate, sheetXml, xlsx } from "./xlsx"
import { crc32, storedZip } from "./zip"

const text = (s: string) => new TextEncoder().encode(s)

describe("zip", () => {
  it("computes the standard CRC-32", () => {
    expect(crc32(text("123456789"))).toBe(0xcbf43926)
  })

  it("writes local headers, a central directory and an end record", () => {
    const zip = storedZip([
      { name: "a.txt", data: text("hei") },
      { name: "b/c.txt", data: text("på deg") },
    ])
    const view = new DataView(zip.buffer)
    expect(view.getUint32(0, true)).toBe(0x04034b50)
    const end = zip.length - 22
    expect(view.getUint32(end, true)).toBe(0x06054b50)
    expect(view.getUint16(end + 10, true)).toBe(2)
    const centralAt = view.getUint32(end + 16, true)
    expect(view.getUint32(centralAt, true)).toBe(0x02014b50)
  })
})

describe("xlsx", () => {
  it("counts dates as Excel does", () => {
    expect(excelDate("1900-03-01")).toBe(61)
    expect(excelDate("2026-12-14")).toBe(46370)
  })

  it("names columns like Excel", () => {
    expect(columnName(0)).toBe("A")
    expect(columnName(25)).toBe("Z")
    expect(columnName(26)).toBe("AA")
  })

  it("writes styled cells and escapes text", () => {
    const xml = sheetXml({
      name: "Uke 51",
      widths: [21.5, 24],
      rows: [
        [{ value: "Uke 51", style: "label" }, null],
        [null, { value: 46370, style: "date" }],
        [
          { value: "", style: "name" },
          { value: "A & B <C>", style: "leader" },
        ],
      ],
    })
    expect(xml).toContain('<col min="1" max="1" width="21.5" customWidth="1"/>')
    expect(xml).toContain(
      '<c r="A1" s="1" t="inlineStr"><is><t xml:space="preserve">Uke 51</t></is></c>',
    )
    expect(xml).toContain('<c r="B2" s="3"><v>46370</v></c>')
    expect(xml).toContain('<c r="A3" s="5"/>')
    expect(xml).toContain("A &amp; B &lt;C&gt;")
  })

  it("packs a workbook Excel can open", () => {
    const file = xlsx({ name: "Uke 51", widths: [], rows: [] })
    const names = new TextDecoder().decode(file)
    for (const part of [
      "[Content_Types].xml",
      "_rels/.rels",
      "xl/workbook.xml",
      "xl/_rels/workbook.xml.rels",
      "xl/styles.xml",
      "xl/worksheets/sheet1.xml",
    ]) {
      expect(names).toContain(part)
    }
  })
})
