import { afterEach, describe, expect, it } from "vitest";

import {
  classRows,
  courseFilter,
  coursesHeading,
  popupButton,
  toddleRadios,
} from "./selectors";

afterEach(() => {
  document.body.innerHTML = "";
});

/* Trimmed copies of Toddle's markup (e2e/toddle.mjs has the same). */
const HOME_ROW = (id: string, title: string) =>
  `<div data-test-id="course-feed-table-class-${id}"><div class="CourseFeed__classesLeftContainer___x"><div class="text-body">${title}</div></div><button>›</button></div>`;
const PROFILE_ROW = (id: string, title: string, canOpen: boolean) =>
  `<div class="Classes__classContainer___x"><div>${canOpen ? `<button data-test-id="studentProfile-classes-navigateToClass-${id}-button">` : "<span>"}<div class="Classes__titleLabel___x">${title}</div>${canOpen ? "</button>" : "</span>"}</div><button data-test-id="studentProfile-classes-removeClass-${id}-button">⊖</button></div>`;

describe("class rows", () => {
  it("the home page's: the id, and the name's place at the end of the row, before its arrow", () => {
    document.body.innerHTML = HOME_ROW("7001", "Biology 1");
    const [r] = classRows();
    expect(r?.id).toBe("7001");
    expect(r?.profile).toBe(false);
    expect(r?.home).toBe(r?.row);
    expect(r?.before?.tagName).toBe("BUTTON");
    expect(r?.before?.parentElement).toBe(r?.row);
  });

  it("a home row without its arrow: the name goes at the row's end", () => {
    document.body.innerHTML = HOME_ROW("7001", "Biology 1").replace(
      /<button[^>]*>.*?<\/button>/,
      "",
    );
    const [r] = classRows();
    expect(r?.before).toBeNull();
  });

  it("a profile's: one per class (two buttons each), the name inside the title", () => {
    document.body.innerHTML =
      PROFILE_ROW("7001", "Biology 1", true) +
      PROFILE_ROW("7004", "Chemistry 1", false);
    const rows = classRows();
    expect(rows.map((r) => r.id)).toEqual(["7001", "7004"]);
    expect(rows.every((r) => r.profile)).toBe(true);
    expect(rows.map((r) => r.home.textContent)).toEqual([
      "Biology 1",
      "Chemistry 1",
    ]);
  });

  it("an id that is not a plain number is not a class", () => {
    document.body.innerHTML =
      HOME_ROW("x1", "Odd") + HOME_ROW("", "Empty") + HOME_ROW("12", "Fine");
    expect(classRows().map((r) => r.id)).toEqual(["12"]);
  });
});

const FILTER = `<div id="popup" class="FiltersPopup__innerContainer___x"><div role="radiogroup" class="FiltersPopup__sectionContainer___x"><div class="Item__x"><label data-test-id="learningCoursesList-FilterHeader-courseView-ALL_COURSES-radio-button"><input type="radio" checked><span class="text-body">All courses</span></label></div><div class="Item__x"><label data-test-id="learningCoursesList-FilterHeader-courseView-MY_COURSES-radio-button"><input type="radio"><span class="text-body">My courses</span></label></div></div><div><button>Cancel</button><button> Apply </button></div></div><div><button>Apply</button></div>`;

describe("the course filter", () => {
  it("Toddle's group, the list its options sit in, one option's wrapper", () => {
    document.body.innerHTML = FILTER;
    const f = courseFilter();
    expect(f?.group.getAttribute("role")).toBe("radiogroup");
    expect(f?.list).toBe(f?.group);
    expect(f?.item.className).toBe("Item__x");
    expect(toddleRadios(f!.group)).toHaveLength(2);
  });

  it("none while the popup is not in the page", () => {
    document.body.innerHTML = "<main></main>";
    expect(courseFilter()).toBeNull();
  });

  it("Apply and Cancel: the popup's own, never another's", () => {
    document.body.innerHTML = FILTER;
    const f = courseFilter()!;
    const apply = popupButton(f.group, "Apply");
    expect(apply?.closest("#popup")).not.toBeNull();
    expect(popupButton(f.group, "Cancel")?.textContent).toBe("Cancel");
  });

  it("never a button outside the filter popup, however near", () => {
    /* the popup has no Cancel of its own; the page around it does */
    document.body.innerHTML = `<main><button>Cancel</button><section>${FILTER.replace(
      "<button>Cancel</button>",
      "",
    )}</section></main>`;
    const f = courseFilter()!;
    expect(popupButton(f.group, "Cancel")).toBeNull();
    expect(popupButton(f.group, "Apply")?.closest("#popup")).not.toBeNull();
    /* a radio group that is not in Toddle's filter popup has no buttons */
    document.body.innerHTML = FILTER.replace(
      'class="FiltersPopup__innerContainer___x"',
      "",
    ).replace('class="FiltersPopup__sectionContainer___x"', "");
    expect(popupButton(courseFilter()!.group, "Apply")).toBeNull();
  });
});

describe("the section heading", () => {
  it("the innermost element that starts with the title", () => {
    document.body.innerHTML =
      "<div><div><h6>Courses and classes</h6><button>Filter</button></div></div>";
    expect(coursesHeading()?.tagName).toBe("H6");
  });

  it("still found with the extension's own tag inside it", () => {
    document.body.innerHTML =
      '<div><h6>Courses and classes<div data-tee-feature="my-classes"></div></h6></div>';
    expect(coursesHeading()?.tagName).toBe("H6");
  });

  it("none on a page without it", () => {
    document.body.innerHTML = "<h6>Something else</h6>";
    expect(coursesHeading()).toBeNull();
  });
});
