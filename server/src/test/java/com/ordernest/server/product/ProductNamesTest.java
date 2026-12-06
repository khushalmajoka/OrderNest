package com.ordernest.server.product;

import static org.junit.jupiter.api.Assertions.assertEquals;

import org.junit.jupiter.api.Test;

class ProductNamesTest {

    @Test
    void mainWordsGetACapitalSmallWordsStaySmall() {
        assertEquals("Wooden Crate 5 x 5", ProductNames.write("WOODEN CRATE 5x5"));
        assertEquals("Wooden Crate 5 x 5", ProductNames.write("WOODEN CRATE 5 X 5"));
        assertEquals("Couple Cutout with Initials", ProductNames.write("couple cutout with initials"));
        assertEquals("Couple Cutout with Initials", ProductNames.write("Couple Cutout With Initials"));
        assertEquals("Cart Pant Packing", ProductNames.write("cart pant packing"));
        assertEquals("The Photo Frame of Love", ProductNames.write("the photo frame of love"));
        assertEquals("Frame for Her", ProductNames.write("frame for her"));
        assertEquals("With Love", ProductNames.write("with love"));
        assertEquals("Gift With", ProductNames.write("gift with")); // the first and the last word always get a capital
    }

    @Test
    void sizesAreWrittenWithX() {
        assertEquals("Frame 17 x 23", ProductNames.write("frame 17/23"));
        assertEquals("Frame 17 x 23", ProductNames.write("Frame 17X23"));
        assertEquals("Frame 8.5 x 11", ProductNames.write("frame 8.5*11"));
        assertEquals("Poster 12 x 18 inch", ProductNames.write("poster 12x18 inch"));
        assertEquals("Frame 4 x 6 x 2", ProductNames.write("frame 4x6x2"));
    }

    @Test
    void shortCodesAndMixedWordsStay() {
        assertEquals("LED Photo Frame", ProductNames.write("LED photo frame"));
        assertEquals("3D Crystal Cube", ProductNames.write("3D crystal cube"));
        assertEquals("A4 Size Album", ProductNames.write("a4 size album"));
        assertEquals("MDF Board", ProductNames.write("MDF board"));
        assertEquals("iPhone Cover", ProductNames.write("iPhone cover"));
    }

    @Test
    void allCapitalsIsWrittenNormally() {
        assertEquals("Wooden Frame", ProductNames.write("WOODEN FRAME"));
        assertEquals("Photo Mug", ProductNames.write("PHOTO MUG"));
    }

    @Test
    void punctuationAndOtherScripts() {
        assertEquals("Wall-Mounted Shelf", ProductNames.write("wall-mounted shelf"));
        assertEquals("Women's Gift (Small)", ProductNames.write("women's gift (small)"));
        assertEquals("राखी Set", ProductNames.write("राखी set"));
        assertEquals("Frame", ProductNames.write("  frame  "));
        assertEquals("", ProductNames.write(""));
    }
}
