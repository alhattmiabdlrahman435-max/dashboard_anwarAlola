<?php

namespace App\Models;

use App\Models\Concerns\BelongsToAcademicYear;
use Illuminate\Database\Eloquent\Model;

class TeacherSubject extends Model
{
    use BelongsToAcademicYear;

    protected $table = 'teacher_subjects';
    protected $guarded = [];

    protected $casts = [
        'is_custom_type' => 'boolean',
        'show_in_grade_sheet' => 'boolean',
        'show_in_certificate' => 'boolean',
        'show_in_control' => 'boolean',
        'show_in_parent' => 'boolean',
    ];

    public function teacher()
    {
        return $this->belongsTo(User::class, 'teacher_id');
    }

    public function subject()
    {
        return $this->belongsTo(Subject::class, 'subject_id');
    }

    public function schoolClass()
    {
        return $this->belongsTo(SchoolClass::class, 'class_id');
    }
}
