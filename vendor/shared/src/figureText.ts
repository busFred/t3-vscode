/** A figure as numbers and as code: the tables of its values, and pgfplots for a paper. */
import type {
  Figure,
  FigureColors,
  FigureValue,
  MapFigure,
  PlotFigure,
  WorkFigure,
} from "./figure.ts";
import { figureColor, isLight } from "./figureColors.ts";
import { figureValueText, isNumeric, withMinus } from "./figureElements.ts";
import { figureColorsOf, titleOf } from "./figureLayout.ts";
import { BOX_FROM, BOX_NOTE } from "./figureSpread.ts";
import { contoursOf, extentOf, mapScale, type MapScale, plainNumber } from "./figureMap.ts";
import { binValues, boxValues } from "./figureNumbers.ts";

export interface FigureTableText {
  /** The panel it belongs to; empty for a figure of one part. */
  readonly title: string;
  /** The first line is the head. */
  readonly rows: ReadonlyArray<ReadonlyArray<string>>;
}

/** Larger maps are told by their lowest, highest and average value and their file. */
const MAX_TABLE_CELLS = 1000;
const MAX_TABLE_COLUMNS = 32;

const isSmall = ({ values, columns }: MapFigure) =>
  values.length <= MAX_TABLE_CELLS && columns.count <= MAX_TABLE_COLUMNS;

/** The numbers as tables. */
export function figureTables(figure: Figure): ReadonlyArray<FigureTableText> {
  if (figure.kind === "work") return [{ title: "", rows: workRows(figure) }];
  const parts =
    figure.kind === "panels"
      ? figure.panels.map((panel) => ({ title: titleOf(panel), part: panel.figure }))
      : [{ title: "", part: figure }];
  const large = parts.flatMap(({ title, part }) =>
    part.kind === "map" && !isSmall(part) ? [mapSummary(title, part)] : [],
  );
  return [
    ...parts.flatMap(({ title, part }) =>
      part.kind !== "map"
        ? [{ title, rows: plotRows(part) }]
        : isSmall(part)
          ? [{ title, rows: mapRows(part) }]
          : [],
    ),
    ...(large.length === 0
      ? []
      : [{ title: "", rows: [["Map", "Size", "Lowest", "Highest", "Average", "File"], ...large] }]),
  ];
}

function mapSummary(title: string, map: MapFigure): ReadonlyArray<string> {
  const known = map.values.filter((value) => !Number.isNaN(value));
  const [low, high] = extentOf(known);
  const average = known.reduce((sum, value) => sum + value / known.length, 0);
  return [
    title || map.axis,
    `${map.columns.count} × ${map.rows.count}`,
    ...[low, high, average].map((value) => withMinus(plainNumber(value))),
    map.file ?? "",
  ];
}

const sideNames = (side: MapFigure["rows"]) =>
  side.names ??
  Array.from({ length: side.count }, (_, index) =>
    plainNumber(side.from + ((index + 0.5) * (side.to - side.from)) / side.count),
  );

const mapRows = (map: MapFigure): ReadonlyArray<ReadonlyArray<string>> => {
  const columns = map.columns.count;
  return [
    [map.rows.label, ...sideNames(map.columns)],
    ...sideNames(map.rows).map((name, row) => [
      name,
      ...Array.from(map.values.subarray(row * columns, (row + 1) * columns), (value) =>
        Number.isNaN(value) ? "–" : withMinus(plainNumber(value)),
      ),
    ]),
  ];
};

const workRows = (figure: WorkFigure) => [
  ["Work", "State", "Done", "Since"],
  ...figure.rows.map((row) => [
    row.meaning === "" ? row.name : `${row.name}: ${row.meaning}`,
    row.state,
    row.done === null ? "" : `${row.done.count} of ${row.done.total}`,
    row.since,
  ]),
];

function plotRows(figure: PlotFigure): ReadonlyArray<ReadonlyArray<string>> {
  const cell = (value: FigureValue | null) =>
    value === null
      ? "–"
      : figureValueText(value, "") +
        (value.range === null
          ? ""
          : ` (${withMinus(value.range.low.text)} to ${withMinus(value.range.high.text)})`);
  return [
    [figure.xLabel, ...figure.series.map((series) => series.name)],
    ...figure.x.map((x, index) => [
      withMinus(isNumeric(x) ? x : "") || x,
      ...figure.series.map((series) => cell(series.values[index] ?? null)),
    ]),
  ];
}

const LATEX_LETTERS: Readonly<Record<string, string>> = {
  "\\": "\\textbackslash{}",
  "~": "\\textasciitilde{}",
  "^": "\\textasciicircum{}",
  "±": "$\\pm$",
  "×": "$\\times$",
  "°": "$^\\circ$",
  µ: "$\\mu$",
  μ: "$\\mu$",
  "−": "$-$",
};
const latex = (text: string) =>
  text.replace(/[\\~^±×°µμ−]|[&%$#_{}]/g, (letter) => LATEX_LETTERS[letter] ?? `\\${letter}`);

const LATEX_LINES = [
  "solid, mark=*",
  "dashed, mark=square*, mark options={solid, fill=white}",
  "dotted, mark=triangle*, mark options={solid, fill=white}",
  "dashdotted, mark=diamond*",
  "loosely dashed, mark=o, mark options={solid}",
  "densely dashed, mark=pentagon*, mark options={solid}",
  "dashdotdotted, mark=star, mark options={solid}",
  "densely dashdotted, mark=x, mark options={solid}",
];
const LATEX_BARS = [
  "fill=black!70",
  "pattern=north east lines",
  "fill=white",
  "fill=black!25",
  "pattern=north west lines",
  "pattern=crosshatch",
  "pattern=horizontal lines",
  "pattern=vertical lines",
];

/** More numbers than this take LaTeX minutes, or all its memory. */
const MAX_LATEX_CELLS = 10_000;

/** The figure as pgfplots, for a paper. */
export function figureLatex(
  figure: Exclude<Figure, WorkFigure>,
  colors: FigureColors | null = null,
): string {
  const parts = figure.kind === "panels" ? figure.panels : [{ letter: "", title: "", figure }];
  const maps = parts.flatMap(({ figure: part }) => (part.kind === "map" ? [part] : []));
  const isLarge = maps.reduce((sum, map) => sum + map.values.length, 0) > MAX_LATEX_CELLS;
  const kinds = new Set(parts.map((part) => part.figure.kind));
  const caption = [
    figure.caption,
    ...(parts.some(({ figure: part }) => part.kind !== "map" && hasEstimates(part))
      ? ["Some values are estimates."]
      : []),
    ...(kinds.has("boxes") ? [BOX_NOTE] : []),
    ...parts.flatMap(({ figure: part }) =>
      (part.kind === "map" ? part.marks : part.series).flatMap((one) =>
        one.meaning === "" ? [] : [`${one.name}: ${one.meaning.replace(/\.$/, "")}.`],
      ),
    ),
  ].filter((text, index, all) => all.indexOf(text) === index);
  const end = [`\\caption{${latex(caption.join(" "))}}`, "\\end{figure}", ""];
  if (isLarge)
    return [
      "% These maps have too many cells for LaTeX. Copy the picture and save it as figure.png.",
      "% \\usepackage{graphicx}",
      "\\begin{figure}",
      "\\centering",
      "\\includegraphics[width=\\columnwidth]{figure.png}",
      ...end,
    ].join("\n");
  const libraries = [
    ...(kinds.has("bars") ? ["\\usetikzlibrary{patterns}"] : []),
    ...(kinds.has("boxes") ? ["\\usepgfplotslibrary{statistics}"] : []),
    ...(figure.kind === "panels" ? ["\\usepackage{subcaption}"] : []),
  ];
  const chosen = colors ?? figureColorsOf(figure) ?? "blue";
  const drawn = parts.map(({ figure: part }) =>
    part.kind === "map"
      ? mapLatex(
          part,
          mapScale(
            maps.filter((map) => map.axis === part.axis),
            chosen,
          ),
        )
      : plotLatex(part),
  );
  const size = (kind: string) =>
    kind === "map"
      ? "  width=0.72\\linewidth, height=0.72\\linewidth,"
      : "  width=\\linewidth, height=0.8\\linewidth,";
  return [
    `% \\usepackage{pgfplots} \\pgfplotsset{compat=1.17}${libraries.map((one) => ` ${one}`).join("")}`,
    `\\begin{${figure.kind === "panels" ? "figure*" : "figure"}}`,
    "\\centering",
    ...(figure.kind === "panels"
      ? drawn.flatMap((lines, index) => [
          "\\begin{subfigure}{0.48\\textwidth}",
          "\\centering",
          ...lines.map((line) => (line === SIZE ? size(parts[index]!.figure.kind) : line)),
          `\\caption{${latex(figure.panels[index]!.title)}}`,
          `\\end{subfigure}${index % 2 === 1 ? "" : "\\hfill"}`,
        ])
      : drawn.flat()),
    ...(figure.kind === "panels" ? [end[0]!, "\\end{figure*}", ""] : end),
  ].join("\n");
}

const hasEstimates = (figure: PlotFigure) =>
  figure.series.some((one) => one.values.some((value) => value?.isEstimate));

const short = (number: number) => String(Number(number.toPrecision(12)));
const SIZE = "  width=\\columnwidth, height=0.62\\columnwidth,";
const tikz = (options: ReadonlyArray<string>, plots: ReadonlyArray<string>) => [
  "\\begin{tikzpicture}",
  "\\begin{axis}[",
  SIZE,
  ...options,
  "]",
  ...plots,
  "\\end{axis}",
  "\\end{tikzpicture}",
];
const LEGEND = [
  "  legend style={draw=none, font=\\small, at={(0.5,-0.3)}, anchor=north}, legend cell align=left,",
];

function goalLatex(figure: PlotFigure): ReadonlyArray<string> {
  if (figure.goal === null) return [];
  const at = `axis cs:1,${short(figure.goal.value)}`;
  return [
    `  \\draw[dashed] ({rel axis cs:0,0} |- {${at}}) -- ({rel axis cs:1,0} |- {${at}}) node[pos=0, above right, font=\\small] {Goal};`,
  ];
}

function plotLatex(figure: PlotFigure): ReadonlyArray<string> {
  if (figure.kind === "histogram") return histogramLatex(figure);
  if (figure.kind === "boxes") return boxesLatex(figure);
  const isBars = figure.kind === "bars";
  const isPoints = figure.kind === "points";
  const placeOf = (at: number) => (figure.xValues === null ? at + 1 : short(figure.xValues[at]!));
  const every = Math.ceil(figure.x.length / 8);
  const shown = figure.x.map((_, index) => index).filter((index) => index % every === 0);
  const plots = figure.series.flatMap((one, index) => {
    const rows = one.values.map((value, at) => {
      if (value === null) return `    ${placeOf(at)} nan 0 0`;
      const low = value.range === null ? 0 : value.value - value.range.low.value;
      const high = value.range === null ? 0 : value.range.high.value - value.value;
      return `    ${placeOf(at)} ${short(value.value)} ${short(high)} ${short(low)}`;
    });
    const errors = figure.isBand ? "" : ", error bars/.cd, y dir=both, y explicit";
    return [
      ...(figure.isBand ? bandLatex(one.values, placeOf) : []),
      `  \\addplot[black, ${isPoints ? "only marks, " : ""}${(isBars ? LATEX_BARS : LATEX_LINES)[index]}${errors}]`,
      `    table[x=x, y=y${figure.isBand ? "" : ", y error plus=high, y error minus=low"}] {`,
      "    x y high low",
      ...rows,
      "  };",
      ...(figure.series.length > 1 ? [`  \\addlegendentry{${latex(one.name)}}`] : []),
    ];
  });
  const isPlaced = figure.xValues !== null;
  return tikz(
    [
      ...(isBars
        ? ["  ybar, bar width=8pt, enlarge x limits=0.15, ymin=0,"].map((line) =>
            figure.series.some((one) =>
              one.values.some(
                (value) => value !== null && Math.min(value.value, value.range?.low.value ?? 0) < 0,
              ),
            )
              ? line.replace(" ymin=0,", "")
              : line,
          )
        : []),
      ...(figure.xLabel === "" ? [] : [`  xlabel={${latex(figure.xLabel)}},`]),
      `  ylabel={${latex(figure.axis)}},`,
      ...(isPlaced
        ? []
        : [
            `  xtick={${shown.map((index) => index + 1).join(",")}},`,
            `  xticklabels={${shown.map((index) => `{${latex(figure.x[index]!)}}`).join(",")}},`,
          ]),
      ...(figure.log.x ? ["  xmode=log,"] : []),
      ...(figure.log.y ? ["  ymode=log,"] : []),
      "  unbounded coords=jump, tick align=inside,",
      ...LEGEND,
      `  legend columns=2,${isBars ? " area legend," : ""}`,
    ],
    [...plots, ...goalLatex(figure)],
  );
}

const known = (values: ReadonlyArray<FigureValue | null>) =>
  values.filter((value) => value !== null);

/** The ranges as a pale field: along the upper ends and back along the lower ones. */
function bandLatex(
  values: ReadonlyArray<FigureValue | null>,
  placeOf: (at: number) => number | string,
): ReadonlyArray<string> {
  const ends = values.flatMap((value, at) =>
    value === null
      ? []
      : [
          [
            placeOf(at),
            value.range?.low.value ?? value.value,
            value.range?.high.value ?? value.value,
          ],
        ],
  );
  const points = [
    ...ends.map(([at, , high]) => `(${at},${short(Number(high))})`),
    ...[...ends].reverse().map(([at, low]) => `(${at},${short(Number(low))})`),
  ];
  return [
    `  \\addplot[draw=none, fill=blue!15, forget plot] coordinates {${points.join(" ")}} \\closedcycle;`,
  ];
}

function histogramLatex(figure: PlotFigure): ReadonlyArray<string> {
  const { bins, middle } = binValues(known(figure.series[0]!.values).map((value) => value.value));
  const points = [
    ...bins.map((bin) => `(${short(bin.from)},${bin.count})`),
    `(${short(bins.at(-1)!.to)},0)`,
  ];
  const at = `axis cs:${short(middle)},0`;
  return tikz(
    [
      `  xlabel={${latex(figure.axis)}}, ylabel={${latex(figure.xLabel || "Count")}},`,
      "  ymin=0, enlarge x limits=false, tick align=inside,",
    ],
    [
      `  \\addplot[ybar interval, fill=black!15, draw=black] coordinates {${points.join(" ")}};`,
      `  \\draw[dashed] ({${at}} |- {rel axis cs:0,0}) -- ({${at}} |- {rel axis cs:0,1}) node[pos=0.93, right, font=\\small] {Middle value ${short(Number(middle.toPrecision(4)))}};`,
    ],
  );
}

function boxesLatex(figure: PlotFigure): ReadonlyArray<string> {
  const names = figure.series.map((one) => `{${latex(one.name)}}`);
  const places = names.map((_, index) => index + 1).join(",");
  return tikz(
    [
      `  ylabel={${latex(figure.axis)}}, boxplot/draw direction=y,`,
      `  xtick={${places}}, xticklabels={${names.join(",")}}, tick align=inside,`,
    ],
    [
      ...figure.series.flatMap((one, index) => {
        const values = known(one.values).map((value) => value.value);
        if (values.length === 0) return [];
        const box = boxValues(values);
        const parts = `lower whisker=${short(box.low)}, lower quartile=${short(box.lower)}, median=${short(box.middle)}, upper quartile=${short(box.upper)}, upper whisker=${short(box.high)}`;
        return [
          ...(values.length < BOX_FROM
            ? []
            : [
                `  \\addplot[black, boxplot prepared={${parts}, draw position=${index + 1}, box extend=0.3}] coordinates {};`,
              ]),
          `  \\addplot[only marks, mark=*, mark size=0.9pt, blue] coordinates {${values.map((value) => `(${index + 1.25},${short(value)})`).join(" ")}};`,
        ];
      }),
      ...goalLatex(figure),
    ],
  );
}

const MARKS = ["*", "square*", "triangle*", "diamond*"];

function mapLatex(map: MapFigure, scale: MapScale): ReadonlyArray<string> {
  const { rows, columns, values } = map;
  const placeOf = (side: MapFigure["rows"], at: number) =>
    short(side.from + ((at + 0.5) * (side.to - side.from)) / side.count);
  const steps = Array.from({ length: 9 }, (_, index) => figureColor(scale.colors, index / 8));
  const namesOf = (side: MapFigure["rows"], axis: "x" | "y") =>
    side.names === null
      ? []
      : [
          `  ${axis}tick={${side.names.map((_, index) => index + 0.5).join(",")}}, ${axis}ticklabels={${side.names.map((name) => `{${latex(name)}}`).join(",")}},`,
        ];
  return tikz(
    [
      `  xlabel={${latex(columns.label)}}, ylabel={${latex(rows.label)}},`,
      ...(rows.from < rows.to ? ["  y dir=reverse,"] : []),
      ...(columns.from > columns.to ? ["  x dir=reverse,"] : []),
      ...namesOf(columns, "x"),
      ...namesOf(rows, "y"),
      `  enlargelimits=false, colorbar, colorbar style={ylabel={${latex(map.axis)}}},`,
      `  point meta min=${short(scale.low)}, point meta max=${short(scale.high)},`,
      `  colormap={map}{${steps.map((rgb) => `rgb255=(${rgb.join(",")})`).join(" ")}},`,
      ...LEGEND,
      "  legend columns=2, legend style={at={(0.5,-0.42)}},",
    ],
    [
      `  \\addplot[matrix plot*, mesh/cols=${columns.count}, point meta=explicit, forget plot]`,
      "    table[x=x, y=y, meta=c] {",
      "    x y c",
      ...Array.from(
        values,
        (value, index) =>
          `    ${placeOf(columns, index % columns.count)} ${placeOf(rows, Math.floor(index / columns.count))} ${Number.isNaN(value) ? "nan" : short(value)}`,
      ),
      "  };",
      ...contoursOf(map).flatMap(({ level, lines }) => {
        const ink = isLight(
          figureColor(scale.colors, (level - scale.low) / (scale.high - scale.low)),
        );
        return lines.map((line) => {
          const points = line.map(
            ([column, row]) => `(${placeOf(columns, column)},${placeOf(rows, row)})`,
          );
          return `  \\addplot[${ink ? "black" : "white"}, forget plot] coordinates {${points.join(" ")}};`;
        });
      }),
      ...map.marks.flatMap((one, index) => [
        `  \\addplot[only marks, mark=${MARKS[index]}, mark options={draw=black, fill=white}] coordinates {${one.at.map(({ column, row }) => `(${short(column)},${short(row)})`).join(" ")}};`,
        `  \\addlegendentry{${latex(one.name)}}`,
      ]),
    ],
  );
}
