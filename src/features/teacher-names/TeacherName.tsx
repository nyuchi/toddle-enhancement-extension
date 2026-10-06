/**
 * A class's primary teacher, beside the class's name: on Toddle's home page
 * and in a student's profile. Small and quiet, in Toddle's secondary text
 * colour, on one line. Text only: a name from Toddle is never markup.
 */
export function TeacherName({ text }: { text: string }) {
  return (
    <span
      data-slot="teacher-name"
      className="tee-primary-teacher ml-2 text-xs whitespace-nowrap text-muted-foreground"
      title="Primary teacher"
    >
      {text}
    </span>
  );
}
