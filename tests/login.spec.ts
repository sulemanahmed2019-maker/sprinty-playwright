import {test, expect} from '@playwright/test'

import {LoginPage} from '../pages/LoginPage';

test.describe("Valid user can login", () => {
    let loginPage: LoginPage;
    test.beforeEach("User visits the login page", async ({page}) => {
        loginPage = new LoginPage(page);
        await loginPage.goto();
    })
    test("User logs in", async () => {
        await loginPage.login("alex@sprinty.dev", "password");
        await loginPage.expectLoggedIn();
    })
})