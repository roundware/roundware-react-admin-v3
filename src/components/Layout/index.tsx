import React from "react";
import { Layout, LayoutProps, Sidebar, SidebarProps } from "react-admin";
import Appbar from "./Appbar";
import AutoRefresh from "./AutoRefresh";
import ConfirmEmailBanner from "./ConfirmEmailBanner";
import { Menu } from "./Menu";

// Always shown, with or without a project: the Organization pages (Team,
// Settings, Plan) don't need one, and an organization with no projects yet
// could not reach them (2026-11-30). Menu leaves out what needs a project.
const CustomSidebar = (props: SidebarProps) => <Sidebar {...props} />;

const CustomLayout = (props: LayoutProps): JSX.Element => {
  return (
    <>
    <AutoRefresh />
    <Layout
      {...props}
      // @ts-expect-error React.memo wrapping
      appBar={Appbar}
      // eslint-disable-next-line @typescript-eslint/ban-ts-comment
      // @ts-ignore
      sidebar={CustomSidebar}
      menu={Menu}
    >
      <ConfirmEmailBanner />
      {props.children}
    </Layout>
    </>
  );
};

export default CustomLayout;
