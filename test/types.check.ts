import {
  adopt,
  capped,
  mint,
  relocate,
  store,
  type Diagnostic,
  type Fields,
  type Origin,
  type Relocation,
  type Store,
} from "../lib/index.js";

type SjabloonErrorCode = "SJABLOON_SYNTAX" | "SJABLOON_TOO_DEEP";

const diags: Store<SjabloonErrorCode> = store();

interface SjabloonDiagnostic extends Diagnostic<SjabloonErrorCode> {
  readonly blocks?: readonly string[];
}

const compile: Origin = Symbol("one compile");
const fields: Fields<SjabloonErrorCode> = { code: "SJABLOON_SYNTAX", start: 3, end: 4 };
const opts: Relocation = { prefix: "detail.cells[0].value: ", offset: 1 };

let parse = (): never => mint(diags, SyntaxError, "Unexpected {", fields, compile);
capped(diags, "nesting", "SJABLOON_TOO_DEEP", 256, 257, compile) satisfies never;

if (diags.isDiagnostic(parse)) {
  parse.code satisfies SjabloonErrorCode | undefined;
  parse.start satisfies number | undefined;
  diags.origin(parse) satisfies Origin;
  relocate(diags, parse, opts) satisfies Diagnostic<SjabloonErrorCode>;
  relocate(diags, parse, { prefix: "data: ", span: [16, 20] });

  // @ts-expect-error diagnostic metadata is readonly
  parse.start = 1;
}

adopt(
  diags,
  SyntaxError("Unexpected {") as SjabloonDiagnostic,
  { blocks: ["#each"] },
  compile,
) satisfies SjabloonDiagnostic;

// @ts-expect-error a code this package has not declared fails where it is thrown
mint(diags, SyntaxError, "m", { code: "SJABLOON_SYNTX" }) satisfies never;

// @ts-expect-error the same guarantee on the budget mint
capped(diags, "nesting", "SJABLOON_MAX_NEST", 256, 257) satisfies never;

// @ts-expect-error and on adopt, which defines fields the same way
adopt(diags, SyntaxError("m"), { code: "NOPE" });

// @ts-expect-error a primitive is not an object to define fields on
adopt(diags, "not an error") satisfies string;

// @ts-expect-error the second argument is an error class, not its name
mint(diags, "SyntaxError", "m") satisfies never;

// @ts-expect-error a span is a pair, not a single offset
relocate(diags, parse, { span: 16 }) satisfies Diagnostic;
