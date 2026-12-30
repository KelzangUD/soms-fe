import React, { useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  Grid,
  Box,
  Container,
  Paper,
  Typography,
  TextField,
  Button,
  Avatar,
  Link,
} from "@mui/material";
import bg_img from "../assets/images/bg.png";
import LoginIcon from "@mui/icons-material/Login";
import LockIcon from "@mui/icons-material/Lock";
import PersonIcon from "@mui/icons-material/Person";
import KeyIcon from "@mui/icons-material/Key";
import Header from "../layout/Header";
import Footer from "../layout/Footer";
import { Notification, ResetPassword } from "../ui/index";
import Route from "../routes/Route";
import { jwtDecode } from "jwt-decode";

const SignIn = () => {
  const navigate = useNavigate();
  const [formData, setFormData] = useState({
    username: "",
    password: "",
  });
  const [message, setMessage] = useState("");
  const [open, setOpen] = useState(false);
  const [severity, setSeverity] = useState("info");
  const [openForgotPasswordDialog, setOpenForgotPasswordDialog] =
    useState(false);

  const handleChange = (e) => {
    setFormData({ ...formData, [e.target.name]: e.target.value });
  };
  const fetchUserDetails = async (username) => {
    localStorage.removeItem("userDetails");
    const res = await Route(
      "GET",
      `/Common/fetchUserDtls?userId=${username}`,
      null,
      null,
      null
    );
    if (res?.status === 200 && res.data?.roleName) {
      localStorage.setItem("userDetails", JSON.stringify(res.data));
      return true;
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (formData?.username === "" || formData?.password === "") {
      setMessage("Please Fill Up with necessary information");
      setOpen(true);
    } else {
      const res = await Route(
        "POST",
        "/api/v1/auth/authenticate",
        null,
        formData,
        null
      );
      if (res?.status === 200) {
        const decoded = jwtDecode(res?.data?.access_token);

        if (decoded) {
          const response = await Route(
            "GET",
            `/UserDtls/Module?role=${decoded?.roles[1]}&userId=${formData?.username}`,
            res?.data?.access_token,
            null,
            null
          );
          if (response?.status === 200) {
            if (!(await fetchUserDetails(formData?.username))) {
              setMessage("Could not load your role. Please sign in again.");
              setSeverity("error");
              setOpen(true);
              return;
            }
            localStorage.setItem("username", formData?.username);
            localStorage.setItem("access_token", res?.data?.access_token);
            localStorage.setItem("refresh_token", res?.data?.refresh_token);
            localStorage.setItem("privileges", JSON.stringify(response?.data));
            navigate("/home/dashboard");
          } else {
            setMessage(response?.response?.data?.message);
            setSeverity("error");
            setOpen(true);
          }
        }
      } else {
        setMessage(res?.response?.data?.message);
        setSeverity("error");
        setOpen(true);
      }
    }
  };

  const forgotPasswordHandle = () => {
    setOpenForgotPasswordDialog(true);
  };

  return (
    <>
      <Container>
        <Header />
        <Box
          sx={{
            flexGrow: 1,
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
            minHeight: "80vh",
            backgroundImage: `url(${bg_img})`,
            backgroundSize: "cover",
            backgroundPosition: "center",
            backgroundBlendMode: "overlay",
          }}
        >
          <Grid container spacing={4} alignItems="center">
            <Grid item xs={12}>
              <Container maxWidth="xs" sx={{ py: 2 }}>
                <Paper sx={{ py: 4 }}>
                  <Box sx={{ textAlign: "center", mb: 3 }}>
                    <Avatar sx={{ m: "auto", bgcolor: "primary.main", mb: 1 }}>
                      <LockIcon />
                    </Avatar>
                    <Typography variant="h5" fontWeight="bold">
                      Welcome Back!
                    </Typography>
                    <Typography variant="body2" color="textSecondary">
                      Sign in to continue.
                    </Typography>
                  </Box>
                  <form onSubmit={handleSubmit}>
                    <Box
                      sx={{
                        display: "grid",
                        gap: 2,
                        paddingX: "24px",
                        paddingBottom: "24px",
                      }}
                    >
                      <TextField
                        label="User Name"
                        size="medium"
                        fullWidth
                        type="text"
                        name="username"
                        value={formData?.username}
                        onChange={handleChange}
                        required
                        InputProps={{
                          endAdornment: <PersonIcon />,
                        }}
                      />
                      <TextField
                        label="Password"
                        size="medium"
                        fullWidth
                        type="password"
                        name="password"
                        value={formData?.password}
                        onChange={handleChange}
                        required
                        InputProps={{
                          endAdornment: <KeyIcon />,
                        }}
                      />
                      <Button
                        onClick={(e) => {
                          e.preventDefault();
                          forgotPasswordHandle();
                        }}
                        variant="text"
                        sx={{
                          display: "flex",
                          justifyContent: "flex-end",
                          padding: 0,
                          width: "auto",
                          textDecoration: "underline",
                          color: "primary.main",
                          "&:hover": {
                            textDecoration: "underline",
                            color: "primary.dark",
                          },
                          "&:focus": {
                            outline: "none",
                            textDecoration: "underline",
                          },
                        }}
                      >
                        Forgot your password?
                      </Button>
                      <Button
                        variant="contained"
                        color="primary"
                        size="large"
                        fullWidth
                        // onClick={handleSubmit}
                        type="submit"
                        endIcon={<LoginIcon />}
                      >
                        Sign In
                      </Button>
                    </Box>
                  </form>
                </Paper>
              </Container>
            </Grid>
          </Grid>
        </Box>
        <Footer />
      </Container>
      {open && (
        <Notification
          open={open}
          setOpen={setOpen}
          message={message}
          severity={severity}
        />
      )}
      {openForgotPasswordDialog && (
        <ResetPassword
          openForgotPasswordDialog={openForgotPasswordDialog}
          setOpenForgotPasswordDialog={setOpenForgotPasswordDialog}
        />
      )}
    </>
  );
};

export default SignIn;
