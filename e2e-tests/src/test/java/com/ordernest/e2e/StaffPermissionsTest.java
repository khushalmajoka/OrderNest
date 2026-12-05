package com.ordernest.e2e;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.Test;

/** Flow 7: a staff member without "see amounts" sees the orders but no money. */
class StaffPermissionsTest extends BrowserTest {

    @Test
    void staffWithoutSeeAmountsSeesNoAmounts() {
        Api.Owner owner = Api.newShopOwner("staff" + System.currentTimeMillis());
        String token = Api.tokenOf(owner);
        Api.createOrder(token, "Secret Price Vase", "Kiran Joshi", "9876509999", 4321, 1111);
        String username = "helper" + System.currentTimeMillis();
        Api.createStaff(token, username, "{\"createOrders\":true}");

        // the owner sees the money parts of the page (so the check below means something)
        logIn(owner.email(), owner.password());
        waitForText("Secret Price Vase");
        waitForText("Balance to collect");
        browser.manage().deleteAllCookies();
        browser.get(Environment.WEB + "/shop");
        ((org.openqa.selenium.JavascriptExecutor) browser).executeScript("window.localStorage.clear();");

        // the staff member sees the order, but not the money
        logIn(username, "Passw0rd!x1");
        waitForText("Secret Price Vase");
        String page = browser.findElement(org.openqa.selenium.By.tagName("body")).getText();
        assertThat(page).doesNotContain("4,321").doesNotContain("1,111").doesNotContain("₹").doesNotContain("Balance to collect");
    }
}
