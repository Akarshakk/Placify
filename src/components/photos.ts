// Photography used on the landing and auth pages. All free under the Unsplash License
// (https://unsplash.com/license); `page` is the photo's Unsplash page, for credit.
// Loaded straight from Unsplash's CDN (Next image optimisation is off for these, so no next.config change):
// use `sized()` to ask the CDN for a width that fits the slot.
const u = (id: string) => `https://images.unsplash.com/${id}`;

/** Unsplash CDN URL at a given width, cropped and in a modern format. */
export const sized = (src: string, width: number) => `${src}?w=${width}&q=75&auto=format&fit=crop`;

export const PHOTOS = {
  classroom: {
    src: u("photo-1571260899304-425eee4c7efc"),
    alt: "College students at their desks in a classroom, one standing with textbooks",
    page: "https://unsplash.com/photos/iQPr1XkF5F0",
  },
  coding: {
    src: u("photo-1604177091072-b7b677a077f6"),
    alt: "A student working on a laptop, sitting on red steps",
    page: "https://unsplash.com/photos/3S0Ucv4BDCk",
  },
  interview: {
    src: u("photo-1686771416537-bf4a4f263d88"),
    alt: "A candidate talking with an interviewer across a desk",
    page: "https://unsplash.com/photos/-P7kHROe-6A",
  },
  friends: {
    src: u("photo-1517486808906-6ca8b3f04846"),
    alt: "A group of students sitting together on a bench outdoors",
    page: "https://unsplash.com/photos/Q_Sei-TqSlc",
  },
  exam: {
    src: u("photo-1686624386665-4cd01b96d0f6"),
    alt: "Students writing at a long table during a test",
    page: "https://unsplash.com/photos/SPO0ST4nVbY",
  },
  campus: {
    src: u("photo-1680084521816-cc1ad0433ceb"),
    alt: "A white college building behind a wide green lawn",
    page: "https://unsplash.com/photos/PJHeL-Cy8rM",
  },
} as const;
