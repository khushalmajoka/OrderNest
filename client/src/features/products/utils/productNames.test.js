import { writeProductName } from "./productNames";

test("each main word starts with a capital, small words stay small", () => {
  expect(writeProductName("wooden photo frame with stand")).toBe("Wooden Photo Frame with Stand");
});

test("short codes and mixed words stay as typed", () => {
  expect(writeProductName("LED lamp")).toBe("LED Lamp");
  expect(writeProductName("iPhone cover")).toBe("iPhone Cover");
});

test("a size is written with spaces around x", () => {
  expect(writeProductName("frame 17x23")).toBe("Frame 17 x 23");
  expect(writeProductName("box 10*20*30")).toBe("Box 10 x 20 x 30");
});

test("a name typed in capitals only is written normally", () => {
  expect(writeProductName("WOODEN PHOTO FRAME")).toBe("Wooden Photo Frame");
});

test("empty and spaced input is handled", () => {
  expect(writeProductName("")).toBe("");
  expect(writeProductName(null)).toBe("");
  expect(writeProductName("  big    mug ")).toBe("Big Mug");
});
