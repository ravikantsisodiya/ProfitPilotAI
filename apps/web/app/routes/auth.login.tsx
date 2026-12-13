import { Button, Card, FormLayout, Page, Text, TextField } from "@shopify/polaris";
import { useState } from "react";
import {
  type ActionFunctionArgs,
  Form,
  type LoaderFunctionArgs,
  useActionData,
  useLoaderData,
} from "react-router";
import { login } from "../shopify.server.js";

export async function loader({ request }: LoaderFunctionArgs) {
  const errors = await login(request);
  return { errors };
}

export async function action({ request }: ActionFunctionArgs) {
  const errors = await login(request);
  return { errors };
}

export default function AuthLogin() {
  const loaderData = useLoaderData<typeof loader>();
  const actionData = useActionData<typeof action>();
  const [shop, setShop] = useState("");
  const shopError = actionData?.errors?.shop ?? loaderData?.errors?.shop;

  return (
    <Page>
      <Card>
        <Form method="post">
          <FormLayout>
            <Text variant="headingMd" as="h2">
              Log in to ProfitPilot AI
            </Text>
            <TextField
              type="text"
              name="shop"
              label="Shop domain"
              helpText="e.g. my-store.myshopify.com"
              value={shop}
              onChange={setShop}
              autoComplete="on"
              {...(shopError ? { error: shopError } : {})}
            />
            <Button submit variant="primary">
              Log in
            </Button>
          </FormLayout>
        </Form>
      </Card>
    </Page>
  );
}
