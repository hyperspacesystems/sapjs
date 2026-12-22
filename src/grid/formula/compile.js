// A parsed formula to one closure. The closure holds no record ids: a reference compiles to a read
// of the formula's own bound reference at that place in parse order, so one text gives one closure
// for every cell that holds it. Never `new Function` or `eval`: formulas come from pastes, imports
// and peers.

import { lookupFunction } from "./functions.js";
import { CHOOSES, ELEMENTWISE, LIFTED_ARGS, lifted, liftsOf, many } from "./lift.js";
import { applyBinary, error, negate, percent } from "./values.js";

// `lift` is true inside ARRAYFORMULA and FILTER's conditions: operators and one-value functions
// given ranges run element by element there.
function expression(node, places, lift = false) {
  switch (node.type) {
    case "num":
    case "str":
    case "bool": {
      const value = node.value;
      return () => value;
    }
    case "err": {
      const value = error(node.code.toUpperCase());
      return () => value;
    }
    case "ref":
    case "range": {
      const at = places.get(node);
      return (ctx) => ctx.read(at);
    }
    case "unary": {
      const arg = expression(node.arg, places, lift);
      if (node.op !== "-") return arg;
      return lift ? (ctx) => lifted(ctx, [arg(ctx)], ([one]) => negate(one)) : (ctx) => negate(arg(ctx));
    }
    case "postfix": {
      const arg = expression(node.arg, places, lift);
      return lift ? (ctx) => lifted(ctx, [arg(ctx)], ([one]) => percent(one)) : (ctx) => percent(arg(ctx));
    }
    case "binary": {
      const { op } = node;
      const left = expression(node.left, places, lift);
      const right = expression(node.right, places, lift);
      return lift ? (ctx) => lifted(ctx, [left(ctx), right(ctx)], ([a, b]) => applyBinary(op, a, b)) : (ctx) => applyBinary(op, left(ctx), right(ctx));
    }
    case "call": {
      // A core function is found now; any other is looked up each time the formula runs, so a
      // formula compiled before the extended pack loaded finds its function once it is here.
      const core = lookupFunction(node.name);
      const name = node.name;
      const missing = error("#NAME?");
      const liftArg = LIFTED_ARGS.get(name.toUpperCase());
      const each = lift ? ELEMENTWISE.get(name.toUpperCase()) : undefined;
      const lifts = each === undefined ? null : liftsOf(each);
      const chooses = CHOOSES.get(name.toUpperCase());
      // A function that reads where its argument is (ROW, COLUMN, ROWS, COLUMNS) gets the area of a
      // reference argument, not its value. Only core functions do.
      const args = node.args.map((arg, k) => {
        if (core?.areas === true && (arg.type === "ref" || arg.type === "range")) {
          const at = places.get(arg);
          return (ctx) => ctx.area(at);
        }
        // A reference written straight into a call is a range of one cell.
        if (arg.type === "ref") {
          const at = places.get(arg);
          return (ctx) => ctx.read(at, true);
        }
        return expression(arg, places, lift || liftArg?.(k) === true);
      });
      return (ctx) => {
        const fn = core ?? lookupFunction(name);
        if (fn === null) return missing;
        const values = args.map((arg) => arg(ctx));
        // A call that runs once, such as MATCH of one key, searches as it does outside an array.
        const own = lift && (lifts === null || values.some((value, k) => lifts(k) && many(value))) ? Object.assign(Object.create(ctx), { lifted: true }) : ctx;
        const whole = lifts === null || (chooses !== undefined && !values.some((value, k) => chooses(k, values.length) && many(value)));
        return whole ? fn.run(values, own) : lifted(ctx, values, (one) => fn.run(one, own), lifts);
      };
    }
    case "blank":
      return () => null;
    default: {
      const broken = error("#ERROR!");
      return () => broken;
    }
  }
}

// The closure for a parse: `run(ctx)`, where `ctx.read(i, whole)` gives the value of reference i (a
// range for a range, and for a cell when `whole`), `ctx.area(i)` its place, and `ctx.home` the formula's own row and column indexes.
export function compile(parsed) {
  const places = new Map(parsed.refs.map((node, at) => [node, at]));
  return expression(parsed.ast, places);
}

// One closure per formula text.
export function compiler(limit = 10000) {
  const cache = new Map();
  return (f, parsed) => {
    let run = cache.get(f);
    if (run === undefined) {
      if (cache.size >= limit) cache.clear();
      run = compile(parsed);
      cache.set(f, run);
    }
    return run;
  };
}
