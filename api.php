<?php
require_once 'config.php';

$action = $_GET['action'] ?? '';
$input = json_decode(file_get_contents("php://input"), true) ?? $_POST;

switch ($action) {
    // ================= AUTHENTICATION =================
    case 'register':
        $name = trim($input['full_name'] ?? '');
        $email = trim($input['email'] ?? '');
        $pass = $input['password'] ?? '';
        $role = in_array($input['role'] ?? '', ['Admin', 'User']) ? $input['role'] : 'User';

        if (empty($name) || !filter_var($email, FILTER_VALIDATE_EMAIL) || strlen($pass) < 6) {
            sendResponse("error", "Provide a valid name, email, and password (min 6 chars).", [], 400);
        }

        $stmt = $pdo->prepare("SELECT id FROM users WHERE email = ?");
        $stmt->execute([$email]);
        if ($stmt->fetch()) {
            sendResponse("error", "Email is already registered.", [], 409);
        }

        $hashed = password_hash($pass, PASSWORD_DEFAULT);
        $stmt = $pdo->prepare("INSERT INTO users (full_name, email, password, role) VALUES (?, ?, ?, ?)");
        $stmt->execute([$name, $email, $hashed, $role]);

        sendResponse("success", "Registration successful! You can now log in.");
        break;

    case 'login':
        $email = trim($input['email'] ?? '');
        $pass = $input['password'] ?? '';

        $stmt = $pdo->prepare("SELECT * FROM users WHERE email = ?");
        $stmt->execute([$email]);
        $user = $stmt->fetch();

        if ($user && password_verify($pass, $user['password'])) {
            $_SESSION['user_id'] = $user['id'];
            $_SESSION['full_name'] = $user['full_name'];
            $_SESSION['email'] = $user['email'];
            $_SESSION['role'] = $user['role'];

            sendResponse("success", "Login successful.", [
                "user" => [
                    "name" => $user['full_name'],
                    "email" => $user['email'],
                    "role" => $user['role']
                ]
            ]);
        } else {
            sendResponse("error", "Invalid email or password.", [], 401);
        }
        break;

    case 'check_auth':
        if (isset($_SESSION['user_id'])) {
            sendResponse("success", "Authenticated", [
                "user" => [
                    "name" => $_SESSION['full_name'],
                    "email" => $_SESSION['email'],
                    "role" => $_SESSION['role']
                ]
            ]);
        } else {
            sendResponse("error", "Not authenticated", [], 401);
        }
        break;

    case 'logout':
        session_destroy();
        sendResponse("success", "Logged out successfully.");
        break;

    // ================= DASHBOARD STATS =================
    case 'stats':
        requireAuth();
        $total = $pdo->query("SELECT COUNT(*) FROM students")->fetchColumn();
        $active = $pdo->query("SELECT COUNT(*) FROM students WHERE status = 'Active'")->fetchColumn();
        $graduated = $pdo->query("SELECT COUNT(*) FROM students WHERE status = 'Graduated'")->fetchColumn();
        $courses = $pdo->query("SELECT COUNT(DISTINCT course) FROM students")->fetchColumn();

        $recentStmt = $pdo->query("SELECT id, student_code, full_name, course, status, created_at FROM students ORDER BY created_at DESC LIMIT 4");
        $recent = $recentStmt->fetchAll();

        sendResponse("success", "Stats loaded", [
            "stats" => [
                "total" => $total,
                "active" => $active,
                "graduated" => $graduated,
                "courses" => $courses
            ],
            "recent" => $recent
        ]);
        break;

    // ================= STUDENT CRUD & PAGINATION =================
    case 'get_students':
        requireAuth();
        $page = max(1, (int)($_GET['page'] ?? 1));
        $limit = max(1, (int)($_GET['limit'] ?? 5));
        $search = trim($_GET['search'] ?? '');
        $offset = ($page - 1) * $limit;

        $whereSQL = "";
        $params = [];
        if ($search !== '') {
            $whereSQL = "WHERE full_name LIKE ? OR student_code LIKE ? OR email LIKE ? OR course LIKE ?";
            $like = "%$search%";
            $params = [$like, $like, $like, $like];
        }

        // Count total filtered records
        $countStmt = $pdo->prepare("SELECT COUNT(*) FROM students $whereSQL");
        $countStmt->execute($params);
        $totalRecords = (int)$countStmt->fetchColumn();
        $totalPages = ceil($totalRecords / $limit);

        // Fetch paginated records
        $sql = "SELECT * FROM students $whereSQL ORDER BY id DESC LIMIT $limit OFFSET $offset";
        $stmt = $pdo->prepare($sql);
        $stmt->execute($params);
        $students = $stmt->fetchAll();

        sendResponse("success", "Students retrieved", [
            "students" => $students,
            "pagination" => [
                "current_page" => $page,
                "total_pages" => $totalPages,
                "total_records" => $totalRecords,
                "limit" => $limit
            ]
        ]);
        break;

    case 'get_student':
        requireAuth();
        $id = (int)($_GET['id'] ?? 0);
        $stmt = $pdo->prepare("SELECT * FROM students WHERE id = ?");
        $stmt->execute([$id]);
        $student = $stmt->fetch();

        if (!$student) {
            sendResponse("error", "Student not found.", [], 404);
        }
        sendResponse("success", "Student details fetched", ["student" => $student]);
        break;

    case 'add_student':
        requireAdmin(); // Only Admin can add
        $code = trim($input['student_code'] ?? '');
        $name = trim($input['full_name'] ?? '');
        $email = trim($input['email'] ?? '');
        $phone = trim($input['phone'] ?? '');
        $course = trim($input['course'] ?? '');
        $gender = $input['gender'] ?? 'Male';
        $dob = $input['dob'] ?? '';
        $status = $input['status'] ?? 'Active';
        $address = trim($input['address'] ?? '');

        if (empty($code) || empty($name) || !filter_var($email, FILTER_VALIDATE_EMAIL) || empty($course) || empty($dob)) {
            sendResponse("error", "Please fill in all required fields accurately.", [], 400);
        }

        try {
            $stmt = $pdo->prepare("INSERT INTO students (student_code, full_name, email, phone, course, gender, dob, status, address) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)");
            $stmt->execute([$code, $name, $email, $phone, $course, $gender, $dob, $status, $address]);
            sendResponse("success", "Student added successfully.");
        } catch (PDOException $e) {
            sendResponse("error", "Student ID or Email already exists.", [], 409);
        }
        break;

    case 'update_student':
        requireAdmin(); // Only Admin can edit
        $id = (int)($input['id'] ?? 0);
        $code = trim($input['student_code'] ?? '');
        $name = trim($input['full_name'] ?? '');
        $email = trim($input['email'] ?? '');
        $phone = trim($input['phone'] ?? '');
        $course = trim($input['course'] ?? '');
        $gender = $input['gender'] ?? 'Male';
        $dob = $input['dob'] ?? '';
        $status = $input['status'] ?? 'Active';
        $address = trim($input['address'] ?? '');

        if ($id <= 0 || empty($code) || empty($name) || !filter_var($email, FILTER_VALIDATE_EMAIL)) {
            sendResponse("error", "Invalid student data provided.", [], 400);
        }

        try {
            $stmt = $pdo->prepare("UPDATE students SET student_code=?, full_name=?, email=?, phone=?, course=?, gender=?, dob=?, status=?, address=? WHERE id=?");
            $stmt->execute([$code, $name, $email, $phone, $course, $gender, $dob, $status, $address, $id]);
            sendResponse("success", "Student updated successfully.");
        } catch (PDOException $e) {
            sendResponse("error", "Update failed: Duplicate Student ID or Email.", [], 409);
        }
        break;

    case 'delete_student':
        requireAdmin(); // Only Admin can delete
        $id = (int)($input['id'] ?? 0);
        $stmt = $pdo->prepare("DELETE FROM students WHERE id = ?");
        $stmt->execute([$id]);
        sendResponse("success", "Student deleted successfully.");
        break;

    default:
        sendResponse("error", "Invalid API endpoint.", [], 404);
}
?>