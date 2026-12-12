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

    private WebElement field(String selector) {
        return wait.until(ExpectedConditions.visibilityOfElementLocated(By.cssSelector(selector)));
    }

    private void nextStep(String words) {
        wait.until(ExpectedConditions.elementToBeClickable(
                By.xpath("//*[@role='dialog']//button[@type='submit' and normalize-space()='" + words + "']"))).click();
    }

    @Test
    void createAnOrderAndSeeItInTheList() {
        Api.Owner owner = newOwner("create");
        logIn(owner.email(), owner.password());

        // one question at a time: phone, name, product, delivery, money, create
        button("Create Order").click();
        field("input[aria-label='WhatsApp / Phone']").sendKeys("9876543210");
        waitForText("New customer.");
        nextStep("Next");
        field("input[aria-label='Customer name']").sendKeys("Asha Verma");
        nextStep("Next");
        field("input[aria-label='Search your products']").sendKeys("Birthday Cake");
        nextStep("Next");
        waitForText("Customer picks up");
        nextStep("Next");
        field("#quick-advance").sendKeys("500");
        browser.findElement(By.cssSelector("[role=dialog] input[type=number]")).sendKeys("1500");
        nextStep("Next");
        wait.until(ExpectedConditions.presenceOfElementLocated(By.cssSelector("select[aria-label='Order executive'] option[value]:checked:not([value=''])")));
        nextStep("Create order");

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
