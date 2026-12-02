/**
 * A class's primary teacher: at the end of the class's row on Toddle's home
 * page, beside the class title on a student's profile. In Toddle's own text
 * colour and body size (owner's request: black, a little bigger, so it reads
 * as information rather than a hint), on one line. Text only: a name from
 * Toddle is never markup.
 */
export function TeacherName({ text }: { text: string }) {
  return (
    <span
      data-slot="teacher-name"
      className="tee-primary-teacher ms-2 text-small font-medium whitespace-nowrap text-foreground"
      title="Primary teacher"
    >
      {text}
    </span>
  );
}
