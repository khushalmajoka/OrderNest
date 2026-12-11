package com.ordernest.server.product;

import static org.junit.jupiter.api.Assertions.assertEquals;

import java.util.List;
import java.util.Map;
import java.util.Set;
import org.bson.Document;
import org.junit.jupiter.api.Test;

/** Reading the product, its size and how many from what was typed in an order. */
class SuggestionsTest {

    private static Map<?, ?> read(String item) {
        Map<String, Object> result = Suggestions.suggest(List.of(new Document("item", item).append("total", 600)), Set.of(), 1, true);
        return (Map<?, ?>) ((List<?>) result.get("suggestions")).getFirst();
    }

    private static void reads(String item, String name, String sizeLabel) {
        Map<?, ?> found = read(item);
        assertEquals(name, found.get("name"), item);
        assertEquals(sizeLabel, found.get("sizeLabel"), item);
    }

    @Test
    void sizesAsTheyAreTyped() {
        reads("frame 8x10", "Frame", "8 x 10 inch");
        reads("Frame 10 X 8 inches", "Frame", "8 x 10 inch");
        reads("frames 8.5 by 11 cm", "Frame", "8.5 x 11 cm");
        reads("box 4 * 6 * 2 in", "Box", "4 x 6 x 2 inch");
        reads("canvas 12  -  18", "Canvas", "12 x 18 inch");
    }

    @Test
    void weightsAndPieces() {
        reads("cake 1.5 kg", "Cake", "1.5 kg");
        reads("laddu 500gms", "Laddu", "500 g");
        reads("mug 3 pcs.", "Mug", "");
        assertEquals(200.0, read("mug 3 pcs.").get("usualPrice"));
    }
}
