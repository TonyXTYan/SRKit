import SRKitChecks
import Lean.Util.CollectAxioms

/-!
Exhaustive axiom check: every declaration in a `SRKitChecks.*` module must depend only on
`propext`, `Classical.choice` and `Quot.sound`. Fails (exit code ≠ 0) otherwise, so `sorry`,
`native_decide` (`Lean.ofReduceBool`) and custom axioms are all caught. New results are covered
automatically.
-/

open Lean Elab Command

#eval show CommandElabM Unit from do
  let env ← getEnv
  let allowed : List Name := [``propext, ``Classical.choice, ``Quot.sound]
  let mut checked : Nat := 0
  let mut bad : Array (Name × Array Name) := #[]
  for i in [:env.header.moduleNames.size] do
    let mod := env.header.moduleNames[i]!
    unless (`SRKitChecks).isPrefixOf mod do continue
    for c in env.header.moduleData[i]!.constNames do
      if c.isInternal then continue
      let axs ← liftCoreM <| collectAxioms c
      checked := checked + 1
      let extra := axs.filter (fun a => !allowed.contains a)
      unless extra.isEmpty do bad := bad.push (c, extra)
  logInfo m!"checked {checked} declarations; standard axioms only: {bad.isEmpty}"
  -- Guard: a changed import or module prefix must not let the check pass vacuously.
  if checked == 0 then
    logError "no declarations checked: is `SRKitChecks` imported?"
  for (c, extra) in bad do
    logError m!"{c} uses {extra}"
