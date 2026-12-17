plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

android {
    namespace = "com.shenall.store"
    compileSdk = 34

    defaultConfig {
        applicationId = "com.shenall.store"
        minSdk = 24
        targetSdk = 34
        versionCode = 3
        versionName = "3.0.0"

        // Shared Shenall Store API & Firestore backend origins
        buildConfigField(
            "String",
            "PRE_BASE_URL",
            "\"https://ais-pre-22qvp5ah3ez4cc6a45vxax-74288553499.asia-southeast1.run.app\""
        )
        buildConfigField(
            "String",
            "DEV_BASE_URL",
            "\"https://ais-dev-22qvp5ah3ez4cc6a45vxax-74288553499.asia-southeast1.run.app\""
        )
    }

    buildFeatures {
        buildConfig = true
        compose = true
    }

    composeOptions {
        kotlinCompilerExtensionVersion = "1.5.14"
    }

    buildTypes {
        release {
            isMinifyEnabled = false
            proguardFiles(
                getDefaultProguardFile("proguard-android-optimize.txt"),
                "proguard-rules.pro"
            )
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    kotlinOptions {
        jvmTarget = "17"
    }
}

dependencies {
    implementation("androidx.core:core-ktx:1.13.1")
    implementation("androidx.appcompat:appcompat:1.7.0")
    implementation("androidx.lifecycle:lifecycle-runtime-ktx:2.8.4")
    implementation("androidx.activity:activity-compose:1.9.2")
    implementation("androidx.browser:browser:1.8.0")

    implementation(platform("androidx.compose:compose-bom:2024.06.00"))
    implementation("androidx.compose.ui:ui")
    implementation("androidx.compose.ui:ui-graphics")
    implementation("androidx.compose.foundation:foundation")
    implementation("androidx.compose.material3:material3")
    implementation("androidx.compose.material:material-icons-extended")

    implementation("io.coil-kt:coil-compose:2.7.0")
}
