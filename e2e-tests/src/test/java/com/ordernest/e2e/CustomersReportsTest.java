package com.ordernest.e2e;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.Test;
import org.openqa.selenium.By;
import org.openqa.selenium.JavascriptExecutor;
import org.openqa.selenium.support.ui.ExpectedConditions;

/** Customers and Reports: the owner sees them, staff only when given the permission. */
class CustomersReportsTest extends BrowserTest {

    @Test
    void ownerSeesCustomersAndReportsAndStaffNeedThePermission() {
        Api.Owner owner = Api.newShopOwner("cust" + System.currentTimeMillis());
        String token = Api.tokenOf(owner);
        Api.createOrder(token, "Report Vase", "Asha Verma", "9811100011", 900, 100);
        Api.createOrder(token, "Report Lamp", "Asha Verma", "+91 98111 00011", 600, 0);
        String username = "cust-helper" + System.currentTimeMillis();
        Api.createStaff(token, username, "{\"createOrders\":true}");

        logIn(owner.email(), owner.password());
        open("/shop/customers");
        wait.until(ExpectedConditions.visibilityOfElementLocated(By.xpath("//h1[normalize-space()='Customers']")));
        // two orders with the same phone (written two ways) are one customer
        wait.until(ExpectedConditions.visibilityOfElementLocated(By.xpath("//a[normalize-space()='Asha Verma']")));
        assertThat(browser.findElements(By.xpath("//a[normalize-space()='Asha Verma']"))).hasSize(1);
        waitForText("2");

        open("/shop/reports");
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
