/**
 * For the course list tests (feed.test.ts, service.test.ts): Toddle's
 * getCoursesFeed query and an answer with the extension's fields added, as
 * trimmed copies of the shapes Toddle sends and returns (field names only;
 * the values are made up). Moved from test/courses-page.test.mjs.
 */
export const QUERY = `query getCoursesFeed($organizationId: ID!, $after: String, $filters: LearningCourseFilters, $classesFilters: LearningCourseClassFilter) {
  node(id: $organizationId, type: ORGANIZATION) { id ... on Organization { id
    learningCourses(first: 20, after: $after, filters: $filters) { edges { node { ...courseItem } } pageInfo { hasNextPage endCursor } } } } }
fragment courseItem on LearningCourse { id title classes(filters: $classesFilters) { id title isArchived } }`;

export const ME = "1001";
export const person = (id: string, firstName: string, lastName: string) => ({
  id,
  firstName,
  lastName,
});
type P = ReturnType<typeof person>;

/* A class as getCoursesFeed returns it once our fields are added:
   `collaborator` lists every teacher on the class; `userMap` links the one(s)
   ticked Primary teacher to the class's learning course. */
export function cls(
  id: string,
  title: string,
  teachers: P[],
  primaries: string[] = [],
) {
  return {
    id,
    title,
    isArchived: false,
    collaborator: {
      edges: teachers.map((t) => ({ node: { id: t.id } })),
    },
    userMap: {
      edges: teachers.map((t) => ({
        node: {
          isRemovedFromClass: false,
          entities: primaries.includes(t.id)
            ? [{ entityType: "LEARNING_COURSE", user: t }]
            : [],
        },
      })),
    },
  };
}

export const ada = person("2001", "Ada", "Huang");
export const sam = person("3001", "Sam", "Price");
export const ian = person("2002", "Ian", "Page");
export const me = person(ME, "Me", "Myself");

export function feed() {
  return {
    data: {
      node: {
        id: "org",
        learningCourses: {
          edges: [
            {
              node: {
                id: "c1",
                title: "Biology",
                classes: [
                  // Ada is listed first, but Sam is the one ticked primary.
                  cls("k1", "Biology 1", [ada, sam], [sam.id]),
                  cls("k2", "Biology 2", [me, sam], [ME]),
                ],
              },
            },
            {
              node: {
                id: "c2",
                title: "Physics",
                classes: [cls("k3", "Physics 1", [ian])], // no primary set
              },
            },
            { node: { id: "c3", title: "Empty course", classes: [] } },
          ],
          pageInfo: { hasNextPage: true, endCursor: "x" },
        },
      },
    },
  };
}
