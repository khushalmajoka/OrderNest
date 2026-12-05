package com.ordernest.e2e;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.Test;
import org.openqa.selenium.By;
import org.openqa.selenium.support.ui.ExpectedConditions;

/** The Dashboard page shows numbers and charts, and its links open the Orders page. */
class DashboardTest extends BrowserTest {

    @Test
    void ownerSeesNumbersAndChartsAndOpensTheOrdersPage() {
        Api.Owner owner = Api.newShopOwner("dash" + System.currentTimeMillis());
        Api.createOrder(Api.tokenOf(owner), "Dash Vase", "Kiran Das", "9000011122", 1200, 200);

        logIn(owner.email(), owner.password());
        open("/shop/dashboard");
        wait.until(ExpectedConditions.visibilityOfElementLocated(By.xpath("//h1[normalize-space()='Dashboard']")));
        waitForText("Orders today");
        waitForText("Balance to collect");
        waitForText("Orders per day");
        waitForText("Top products");
        assertThat(browser.findElement(By.tagName("body")).getText()).contains("Open orders");

        // the (i) button explains a card in simple words
        browser.findElement(By.cssSelector("button[aria-label='What does \"Orders today\" mean?']")).click();
        waitForText("How many orders were created today");

        // the "Balance to collect" card opens the Orders page with only those orders
        wait.until(ExpectedConditions.elementToBeClickable(By.xpath("//a[contains(., 'Balance to collect')]"))).click();
        wait.until(ExpectedConditions.visibilityOfElementLocated(By.xpath("//h1[normalize-space()='Orders']")));
        assertThat(browser.getCurrentUrl()).contains("/shop/orders");
        waitForText("Dash Vase");
    }
}
