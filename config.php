<?php
session_start();

header("Content-Type: application/json; charset=UTF-8");

$host = "localhost";
$db_name = "student_management";
$username = "root";
$password = ""; // Default XAMPP/WAMP password is empty

try {
    $pdo = new PDO("mysql:host=$host;dbname=$db_name;charset=utf8mb4", $username, $password);
    $pdo->setAttribute(PDO::ATTR_ERRMODE, PDO::ERRMODE_EXCEPTION);
    $pdo->setAttribute(PDO::ATTR_DEFAULT_FETCH_MODE, PDO::FETCH_ASSOC);
} catch (PDOException $e) {
    http_response_code(500);
    echo json_encode(["status" => "error", "message" => "Database connection failed: " . $e->getMessage()]);
    exit;
}

function sendResponse($status, $message, $data = [], $code = 200) {
    http_response_code($code);
    echo json_encode(array_merge(["status" => $status, "message" => $message], $data));
    exit;
}

function requireAuth() {
    if (!isset($_SESSION['user_id'])) {
        sendResponse("error", "Unauthorized. Please log in.", [], 401);
    }
}

function requireAdmin() {
    requireAuth();
    if ($_SESSION['role'] !== 'Admin') {
        sendResponse("error", "Access denied. Admin privileges required.", [], 403);
    }
}
?>