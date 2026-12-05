package com.ordernest.e2e;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.Test;
import org.openqa.selenium.By;
import org.openqa.selenium.JavascriptExecutor;
import org.openqa.selenium.support.ui.ExpectedConditions;

/** Customers and Reports: the owner sees them, staff only when given the permission. */
class CustomersReportsTest extends BrowserTest {

    /** The page has a card list (phone) and a table (computer): use the one that is on screen. */
    private org.openqa.selenium.WebElement visible(By by) {
        return wait.until(d -> d.findElements(by).stream().filter(org.openqa.selenium.WebElement::isDisplayed).findFirst().orElse(null));
    }

    @Test
    void ownerSeesCustomersAndReportsAndStaffNeedThePermission() {
        Api.Owner owner = Api.newShopOwner("cust" + System.currentTimeMillis());
        String token = Api.tokenOf(owner);
        Api.createOrder(token, "Report Vase", "Asha Verma", "9811100011", 900, 100);
        Api.createOrder(token, "Report Lamp", "Asha Verma", "+91 98111 00011", 600, 0);
        Api.createOrder(token, "Nameless Mug", "", "9822200022", 300, 0);
        String username = "cust-helper" + System.currentTimeMillis();
        Api.createStaff(token, username, "{\"createOrders\":true}");

        logIn(owner.email(), owner.password());
        open("/shop/customers");
        wait.until(ExpectedConditions.visibilityOfElementLocated(By.xpath("//h1[normalize-space()='Customers']")));
        // two orders with the same phone (written two ways) are one customer
        wait.until(ExpectedConditions.visibilityOfElementLocated(By.xpath("//a[normalize-space()='Asha Verma']")));
        assertThat(browser.findElements(By.xpath("//a[normalize-space()='Asha Verma']"))).hasSize(1);
        waitForText("2");

        // a customer without a name: shown by phone, and "Add name" saves a name on their orders
        wait.until(ExpectedConditions.elementToBeClickable(By.xpath("//button[starts-with(normalize-space(), 'No name')]"))).click();
        visible(By.xpath("//button[normalize-space()='Add name']")).click();
        visible(By.cssSelector("input[placeholder='Customer name']")).sendKeys("Rohit Sen");
        visible(By.xpath("//button[normalize-space()='Save']")).click();
        waitForText("Name added to 1 order.");

        // Reports is not in the top bar: it opens from the Dashboard
        assertThat(browser.findElements(By.xpath("//nav//a[normalize-space()='Reports']"))).isEmpty();
        open("/shop/dashboard");
        wait.until(ExpectedConditions.elementToBeClickable(By.xpath("//a[normalize-space()='Full report']"))).click();
        wait.until(ExpectedConditions.visibilityOfElementLocated(By.xpath("//h1[normalize-space()='Reports']")));
        waitForText("Orders by day");
        waitForText("Top products");
        waitForText("Table by day");

        // staff without the permission have no Customers or Reports in the bar and are sent back
        browser.get(Environment.WEB + "/shop");
        ((JavascriptExecutor) browser).executeScript("window.localStorage.clear();");
        logIn(username, "Passw0rd!x1");
        assertThat(browser.findElements(By.xpath("//nav//a[normalize-space()='Customers' or normalize-space()='Reports']"))).isEmpty();
        open("/shop/customers");
        wait.until(ExpectedConditions.urlContains("/shop/dashboard"));
    }
}
