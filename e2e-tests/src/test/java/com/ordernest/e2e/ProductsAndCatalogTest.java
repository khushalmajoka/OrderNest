package com.ordernest.e2e;

import org.junit.jupiter.api.Test;
import org.openqa.selenium.By;
import org.openqa.selenium.support.ui.ExpectedConditions;

/** Flows 5 and 6: add a product with a size and price, and the customer's catalog link opens. */
class ProductsAndCatalogTest extends BrowserTest {

    @Test
    void addAProductWithASizeAndPrice() {
        Api.Owner owner = Api.newShopOwner("product" + System.currentTimeMillis());
        logIn(owner.email(), owner.password());

        open("/shop/products");
        button("Add product").click();
        wait.until(ExpectedConditions.visibilityOfElementLocated(By.cssSelector("input[placeholder='e.g. Frame']"))).sendKeys("oak photo frame");
        browser.findElement(By.cssSelector("input[aria-label='Size 1 price']")).sendKeys("450");
        browser.findElement(By.xpath("//button[@type='submit' and normalize-space()='Add product']")).click();

        // the name is written the shopping-site way
        waitForText("Oak Photo Frame");
        waitForText("450");
    }

    @Test
    void theCustomerCatalogLinkOpens() {
        Api.Owner owner = Api.newShopOwner("catalog" + System.currentTimeMillis());
        String token = Api.tokenOf(owner);
        String productId = Api.createProduct(token, "Clay Lamp", 650);
        String link = Api.openCatalogWith(token, productId);

        // no login: a customer just opens the link
        open("/c/" + link);
        waitForText("Clay Lamp");
        waitForText(owner.shopName());
    }
}
