package com.ordernest.e2e;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.Test;
import org.openqa.selenium.By;
import org.openqa.selenium.WebElement;
import org.openqa.selenium.support.ui.ExpectedConditions;

/** Flows 2 to 4: create an order, change its status, and the customer tracks it. */
class OrdersTest extends BrowserTest {

    private Api.Owner newOwner(String name) {
        return Api.newShopOwner(name + System.currentTimeMillis());
    }

    @Test
    void createAnOrderAndSeeItInTheList() {
        Api.Owner owner = newOwner("create");
        logIn(owner.email(), owner.password());

        button("Create Order").click();
        wait.until(ExpectedConditions.visibilityOfElementLocated(By.xpath("//*[normalize-space()='Create New Order']")));
        browser.findElement(By.cssSelector("input[aria-label='Search your products']")).sendKeys("Birthday Cake");
        browser.findElement(By.name("customerName")).sendKeys("Asha Verma");
        browser.findElement(By.name("phone")).sendKeys("9876543210");
        browser.findElement(By.name("total")).sendKeys("1500");
        browser.findElement(By.name("advance")).sendKeys("500");
        browser.findElement(By.xpath("//button[@type='submit' and normalize-space()='Create']")).click();

        waitForText("Order created successfully!");
        waitForText("Birthday Cake");
        waitForText("Asha Verma");
    }

    @Test
    void moveAnOrderToTheNextStatus() {
        Api.Owner owner = newOwner("status");
        Api.createOrder(Api.tokenOf(owner), "Status Mug", "Ravi Shah", "9123456789", 300, 0);
        logIn(owner.email(), owner.password());

        waitForText("Status Mug");
        WebElement next = wait.until(ExpectedConditions.elementToBeClickable(By.cssSelector("button[aria-label^='Move to ']")));
        String nextStatus = next.getAttribute("aria-label").substring("Move to ".length());
        next.click();

        waitForText("Order Received".equals(nextStatus) ? "Pending" : nextStatus);
        WebElement row = browser.findElement(By.xpath("//tr[contains(., 'Status Mug')]"));
        assertThat(row.getText()).contains(nextStatus);
    }

    @Test
    void theCustomerTracksTheOrder() {
        Api.Owner owner = newOwner("track");
        String orderId = Api.createOrder(Api.tokenOf(owner), "Tracked Frame", "Meena Rao", "9876501234", 800, 100);

        open("/");
        wait.until(ExpectedConditions.visibilityOfElementLocated(By.cssSelector("input[placeholder='Order ID']"))).sendKeys(orderId);
        browser.findElement(By.cssSelector("input[placeholder='Phone number']")).sendKeys("9876501234");
        browser.findElement(By.xpath("//button[@type='submit' and normalize-space()='Track']")).click();

        waitForText("Tracked Frame");
        assertThat(browser.findElement(By.tagName("body")).getText()).contains(orderId);
    }
}
