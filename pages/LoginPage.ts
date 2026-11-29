import {expect, Page} from "@playwright/test"

export class LoginPage {
constructor (private page: Page){}
async goto(){

await this.page.goto("/login");

await expect(this.page).toHaveURL(/login/);
};

async login(email: string, password: string){

await this.page.getByLabel("Email").fill(email);

await this.page.getByLabel("Password", { exact: true }).fill(password);

await this.page.getByRole("button", {name: "Sign in"}).click();

};

async expectLoggedIn(){

await expect(this.page).toHaveURL(/dashboard/);

}

async expectError(message: string){
await expect(this.page).not.toHaveURL(/dashboard/);

await expect(this.page.locator(".auth__error")).toHaveText(message);

}
};
