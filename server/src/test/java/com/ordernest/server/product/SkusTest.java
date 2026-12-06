package com.ordernest.server.product;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;

import org.bson.Document;
import org.junit.jupiter.api.Test;

/** The code made for a size, and the rules for a typed one. */
class SkusTest {

    private static Document size(String name, Document size) {
        return new Document("name", name).append("size", size);
    }

    private static Document inches(Object length, Object breadth) {
        return new Document("kind", "dimensions").append("length", length).append("breadth", breadth).append("dimUnit", "inch");
    }

    @Test
    void codeFromNameAndSize() {
        assertEquals("FRA-6X8", Skus.suggest(size("Frame", inches(6, 8))));
        assertEquals("FRA-FLO-6X8", Skus.suggest(size("Frame Floral", inches(6.0, 8.0))));
        assertEquals("FRA-8.5X10", Skus.suggest(size("frame", inches(8.5, 10))));
        assertEquals("MUG", Skus.suggest(size("Mug", new Document("kind", "none"))));
        assertEquals("CAK-0.5KG", Skus.suggest(size("Cake", new Document("kind", "weight").append("weight", 0.5).append("weightUnit", "kg"))));
        assertEquals("TRA-20X30CM", Skus.suggest(size("Tray", new Document("kind", "dimensions").append("length", 20).append("breadth", 30).append("dimUnit", "cm"))));
        assertEquals("T-EXT-LAR", Skus.suggest(size("T", new Document("kind", "text").append("text", "Extra Large"))));
    }

    @Test
    void onlyTheFirstTwoWordsAndThreeLettersEach() {
        assertEquals("RES-CUT-5X5", Skus.suggest(size("Resin Cutout Stand Big", inches(5, 5))));
    }

    @Test
    void nameWithoutLettersOrNumbersIsItem() {
        assertEquals("ITEM", Skus.suggest(size("फ्रेम", new Document("kind", "none"))));
        assertEquals("ITEM", Skus.suggest(size("", new Document("kind", "none"))));
    }

    @Test
    void typedCodesAreChecked() {
        assertEquals("FRA-8X10", Skus.clean("  fra-8x10 "));
        assertNull(Skus.problem("FRA-8X10"));
        assertNull(Skus.problem("A"));
        assertNull(Skus.problem("CAK-0.5KG"));
        assertNotNull(Skus.problem(""));
        assertNull(Skus.problem("FRA 8"));
        assertNull(Skus.problem("FRA.8 BIG"));
        assertEquals("FRA 8", Skus.clean("  fra   8 "));
        assertNotNull(Skus.problem("-FRA"));
        assertNotNull(Skus.problem("FRA/8"));
        assertNull(Skus.problem("A".repeat(40)));
        assertNotNull(Skus.problem("A".repeat(41)));
    }
}
