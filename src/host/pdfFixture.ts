/** A PDF of one line on each page. */
export function pdfOf(lines: ReadonlyArray<string>): string {
  const objects = ["<</Type/Catalog/Pages 2 0 R>>", `<</Type/Pages/Kids[${lines.map((_, at) => `${4 + at * 2} 0 R`).join(" ")}]/Count ${lines.length}>>`, "<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>",
    ...lines.flatMap((line, at) => { const content = `BT /F 12 Tf 72 700 Td (${line}) Tj ET`; return [`<</Type/Page/Parent 2 0 R/MediaBox[0 0 612 792]/Resources<</Font<</F 3 0 R>>>>/Contents ${5 + at * 2} 0 R>>`, `<</Length ${content.length}>>stream\n${content}\nendstream`]; })];
  let text = "%PDF-1.4\n"; const places = objects.map((object, at) => { const place = text.length; text += `${at + 1} 0 obj\n${object}\nendobj\n`; return place; }), start = text.length;
  return `${text}xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${places.map((place) => `${String(place).padStart(10, "0")} 00000 n \n`).join("")}trailer<</Size ${objects.length + 1}/Root 1 0 R>>\nstartxref\n${start}\n%%EOF`;
}
