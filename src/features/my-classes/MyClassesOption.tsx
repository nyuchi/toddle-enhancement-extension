/**
 * "My classes", the third option in the Courses section of Toddle's home
 * page filter, after Toddle's own All courses and My courses.
 *
 * It joins Toddle's own radio group, whose options are native radios, so it
 * is one too: a native radio in Mzizi's Label, drawn the way Mzizi's
 * radio-group item is (its classes, on N1 tokens). Mzizi's RadioGroupItem
 * itself is a Radix button that only works inside its own RadioGroup root,
 * and this option has to sit in Toddle's.
 */
import { Label } from "@/components/ui/label";

export const OPTION_TEST_ID = "tee-courseView-MY_CLASSES-radio-button";

export function MyClassesOption({
  checked,
  onChoose,
}: {
  checked: boolean;
  onChoose: () => void;
}) {
  return (
    <Label
      data-slot="my-classes-option"
      data-test-id={OPTION_TEST_ID}
      title="Only the classes you teach"
      className="cursor-pointer gap-1.5 py-1 text-sm leading-5 font-medium text-foreground"
    >
      <input
        type="radio"
        value="TEE_MY_CLASSES"
        checked={checked}
        onChange={onChoose}
        className="peer relative size-4 shrink-0 cursor-pointer appearance-none rounded-full border border-input bg-background transition-colors outline-none checked:border-primary checked:bg-primary checked:inset-ring-3 checked:inset-ring-background focus-visible:border-ring"
      />
      <span>My classes</span>
    </Label>
  );
}
